# Incident runbook

What the on-call maintainer does when an alert from [`monitoring.md`](monitoring.md) fires or a user reports a fault:
severity, first steps, rollback, restore, the personal-data breach path with the 72-hour deadline, and the service
level objectives of the pilot. Engineering standards S9.8, S14.6, S15.6, S15.7 and S15.9.

Keep the contacts (both maintainers' phone numbers, the club's data-protection contact, the cyber_Folks, GitHub and
vendor logins, the hosts' SSH access) in the team password manager, never in this repository.

## Severity levels

| Level | Examples | Response | Who is told |
|---|---|---|---|
| **SEV1** | app unavailable; a host lost; data lost or corrupted; a suspected personal-data breach; payments recorded wrongly for many members | start within 15 min, any hour; work until mitigated | both maintainers at once; the club contact within 1 h |
| **SEV2** | one major function broken (sign-in for a group, payments webhook failing, e-mails not sent); worker stopped; backup failed or missed | start within 2 h during the day, next morning at night | both maintainers; the club contact if members notice |
| **SEV3** | one user or one screen affected, a workaround exists; a fingerprint in the weekly digest | next working day; an issue in the tracker | the reporter |

A suspected breach is always SEV1 until the assessment below says otherwise. When in doubt, pick the higher level.

## First 15 minutes

1. **Acknowledge** the alert in the monitor, so the other maintainer knows someone is on it. The first to acknowledge
   is the incident lead until they hand it over in writing.
2. **Start the timeline**: a note (or an issue labelled `incident`, without personal data) with times in UTC — when it
   started, when it was noticed, every action and its result.
3. **Look**: `curl -s -w '%{http_code}\n' https://<host>/api/healthz`; on the host (SSH per [`vps.md`](vps.md)):
   `sudo vereino-deploy status` (serving release and slot, health), `sudo docker ps -a` (which container is down or
   restarting), `df -h /var/lib/docker`, `free -m`, `journalctl -u vereino-host-check -n 5 -o cat`; the last runs of
   `.github/workflows/deploy.yml` (what was deployed when); the app, worker and job logs with the filters of
   `monitoring.md`. Who changed what on the host is in `journalctl _COMM=sudo` and `/var/log/auth.log` (30 days);
   deploys and rollbacks are GitHub deployment records. The host does not answer at all → *Host lost* below.
4. **Decide**: a deploy in the last hour and the fault started after it → **roll back** first, investigate later.
   Personal data may have been seen, changed, lost or sent to the wrong person → start the **breach path** in
   parallel; the clock runs from the moment you became aware.
5. **Tell**: SEV1 → the other maintainer now and the club contact within an hour (what is affected, what members
   should do, when the next update comes). No personal data in chat messages.

## Playbooks by alert

| Alert | Likely cause | Steps |
|---|---|---|
| Health check failing, `[healthz] Infrastructure probe failed component=database` | PostgreSQL down, restarting or out of disk/connections | `sudo docker ps -a --filter name=vereino-postgres`, `sudo docker logs vereino-postgres-1 --since 1h`, `df -h /var/lib/docker`. Start it if it is stopped (`sudo docker start vereino-postgres-1`). Disk full → free disk (old images: `sudo docker image prune -a` keeps the running ones; logs) or move to a larger plan; never delete data files. Still failing after 15 min → restore path |
| Health check failing, `component=redis` | Redis down or out of memory | `sudo docker start vereino-redis-1` (queue state is recoverable, S15.8: jobs are idempotent and re-derived from PostgreSQL). Check `maxmemory-policy noeviction`, its 256 MB limit and `vereino.ops.host.oom` |
| Health check failing, both probes fine in logs | app slot crashed or a bad deploy | `sudo vereino-deploy status`, `sudo docker logs vereino-app-blue-1` / `vereino-app-green-1`; roll back (below) |
| Health check and host-check heartbeat both silent, SSH times out | the host is down or unreachable | cyber_Folks panel: is the VPS running, any notice; restart it there. Not back within 30 minutes → *Host lost* |
| Worker heartbeat missing | worker crashed, queue stuck, no club schedules, database down | `sudo docker logs vereino-worker-1 --since 1h`: `"Dispatch sweep finished"` (last time), `"Job failed"`, crash loop. Restart it (`sudo docker restart vereino-worker-1`). No sweeps at all after a release → `yarn mercato foundation club-jobs status` and the per-club jobs of `deploy.md` |
| Backup failed (`vereino.ops.backup.failed`) or missed | bucket credentials, encryption key, network, a missing attachments mount, a stopped timer, the host down | `journalctl -u vereino-backup --since -1d -o cat`: the failed line's `step` and `reason` (`dump-failed`, `vault-snapshot`, `files-archive`, …), [`backups.md`](backups.md) → *Logs and the alert*. Missed: `systemctl list-timers vereino-backup.timer`. Fix, run it once by hand (`sudo systemctl start vereino-backup.service`) and confirm `vereino.ops.backup.succeeded`. Two nights without a backup is SEV1 (RPO broken) |
| Deploy failed (GitHub job `deploy-*` red) | migration failure, new slot not healthy in 120 s, refused digest, missing variable | The previous release keeps serving (BR-H2); the job log ends with `vereino-deploy`'s JSON line naming the failed `step`. Fix forward with a new commit; `migrate` failed → read `sudo docker logs` of the `migrate` run in the job log first |
| Disk above 70 % (`vereino.ops.host.disk.high`) | data, file uploads, images or logs growing | Plan the next plan this week (D-047 point 7, [`capacity.md`](capacity.md)); `sudo docker system df` shows what grew |
| Disk above 85 % (`vereino.ops.host.disk.critical`) | as above, fast | SEV2: free disk now (`sudo docker image prune -a`, `sudo journalctl --vacuum-time=7d`), then upgrade the plan; PostgreSQL stops on a full disk |
| Memory above 75 % for a week (`vereino.ops.host.memory.high`) | growth, a leak, a larger club | Plan the next plan (D-047 point 7); compare `docker stats --no-stream` with the limits of the VPS spec |
| Out-of-memory kill (`vereino.ops.host.oom`) | a container over its `mem_limit`, or the host out of memory | `journalctl -k --since -1h \| grep -i 'killed process'` names the process; `sudo docker ps -a` shows which container restarted. Repeated kills of one container → raise its limit in `deploy/vps/compose.yml` within the plan or upgrade |
| Host check failed (`vereino.ops.host.check.failed`) or its heartbeat missing | timer stopped, nothing deployed yet, state directory unwritable | `journalctl -u vereino-host-check -n 20`, `systemctl list-timers vereino-host-check.timer`; run `sudo vereino-deploy host-check` by hand |
| Flood of requests: many `Sessionless request over its rate limit` lines, 5xx or a failing health check with healthy database and Redis | an attack or abusive traffic | [`edge-proxy.md` → *An attack before a proxy exists*](edge-proxy.md#a-an-attack-before-a-proxy-exists): the app's limits first, then blocking addresses at the host; when they do not stop it, the edge-proxy trigger of D-043 fires |
| 5xx spike (digest) | a bug or a dependency | `"Application error reported"` lines give the `error.code` fingerprint; open an issue per fingerprint |

## Rollback

A rollback **serves the previous release again** (S14.6, VPS spec DD-H13, J-H03): the `rollback` job of
`.github/workflows/deploy.yml` for the environment (production needs the owner's approval), or on the host
`sudo vereino-deploy rollback`. It starts `previous` in the idle slot and recreates the worker, without the `migrate`
job and without the role-ACL sync (BR-H3); the last line is `{"status":"rolled_back","digest":…}`. Migrations are
backward compatible for one release (S5.4), so a rollback **never runs `down()`** and never touches the database. If a migration itself damaged data, rolling back
code does not help: take the restore path.

After rolling back, confirm `/api/healthz` answers 200, sign in once, and record the rolled-back version in the
timeline.

## Restore from backup

Use it only when data is lost or corrupted, never to fix an availability fault. Recovery rests on the nightly encrypted
off-site copies (database, key store, uploaded files; no PITR, Q-H04), so **up to 24 hours of data can be lost**; the
restore procedure, its scripts and the drill record live with the backup job ([`backups.md`](backups.md)). The outline
(S15.7):

1. Put the app in maintenance so nothing is sent or charged while you restore: both kill switches of ADR-019 off
   (`VEREINO_EMAIL_SENDING_ENABLED`, `VEREINO_ONLINE_PAYMENTS_ENABLED`). They are specified but not built yet
   (checked 2026-11-20); until they are, stop the worker (`sudo docker stop vereino-worker-1`: no job sends or charges
   anything) and ask the club to stop using the app until the switch in step 4.
2. Restore the chosen dump into a **sibling** database on the host's PostgreSQL (`createdb` a new name; never over the
   damaged one — it is evidence and the fallback), with the restore command of [`backups.md`](backups.md).
3. Verify it: row counts per table against the dump, sign in on a staging copy if time allows.
4. Point `DATABASE_URL` in `/etc/vereino/app.env` at the sibling database and redeploy the serving release
   (`sudo vereino-deploy deploy <current digest> --allow-older`), which starts both slots' successor and the worker.
5. Reconcile what happened between the restore point and the switch: re-fetch Stripe payments and refunds and replay
   them through the idempotent fulfilment; re-deliver provider webhooks from their dashboards; list the e-mails sent in
   that window from the provider log so affected users can be told.
6. Turn maintenance off; tell the club what was lost and what was reconciled.

Target: back in service within **60 minutes** of the decision to restore (RTO).

## Host lost

VPS spec J-H04 (D-047: one host per environment, no second one standing by). The uptime and host-check alerts fire,
SSH does not answer, and the VPS does not come back in the cyber_Folks panel within 30 minutes (or cyber_Folks reports
it lost). SEV1 for production. **RTO target ≤ 4 hours, RPO up to 24 hours** (the last nightly backup).

1. Start the timeline; tell the club contact that the app is down and when the next update comes.
2. The owner orders a new VPS of the same plan (and, if cyber_Folks can still reach the old disk, asks them to keep it:
   it is evidence and may hold newer data than the backup).
3. Rebuild from the backups: [`backups.md` → *Rebuilding a lost host*](backups.md#rebuilding-a-lost-host-j-h04-drill-h01)
   — `host-setup.sh`, the secrets from the password manager into `/etc/vereino/`, `vereino-deploy deploy` of the last
   release, then one `backup-restore.mjs` run for the database, the Vault snapshot and the uploaded files.
4. Move the DNS A records of the instance host and `*.` of the club domain (TTL 300 s) to the new address; Caddy
   obtains certificates again on first visit.
5. Reconcile the window between the last backup (02:30 UTC) and the loss as in step 5 of *Restore from backup*:
   Stripe, provider webhooks, e-mails; tell the club what was lost.
6. Re-enable the timers and the monitor's checks for the new host ([`monitoring.md`](monitoring.md) → *Owner
   checklist*), record the RTO, and write the post-incident note.

## Personal-data breach path (S9.8)

A breach is any security incident that leads to the accidental or unlawful destruction, loss, alteration, unauthorised
disclosure of, or access to personal data (GDPR Art. 4(12)): a leaked database dump or key, a member seeing another
member's data, an e-mail sent to the wrong guardian, a lost backup, ransomware, and also data that is **unavailable**
for long enough to harm someone.

**Who notifies.** The club is the controller of its members' data; the Vereino operator processes it for the club
(who signs the data processing agreement is still open, ENG-Q-03 — until it is settled, follow both columns).

| Step | Operator (processor) | Club (controller) |
|---|---|---|
| Tell the other side | the club's data-protection contact **without undue delay** after becoming aware (Art. 33(2)); aim for **within 24 h**, with what is known so far | — |
| Notify the supervisory authority | — (only for data where the operator is itself the controller, e.g. its own accounts) | **UODO within 72 hours** of becoming aware, unless the breach is unlikely to result in a risk to people's rights and freedoms (Art. 33(1)); later than 72 h only with the reasons for the delay. Information may be given in phases (Art. 33(4)). Use UODO's electronic notification form (linked from uodo.gov.pl) |
| Inform the people affected | supply the facts the club needs | **without undue delay** when the breach is likely to result in a **high risk** (Art. 34) |
| Record it | enter it in the breach register | enter it in its own register (Art. 33(5)) |

The operator helps the club meet its deadline: give it the content of Art. 33(3) as soon as known — the nature of the
breach, the categories and approximate number of people and records, the likely consequences, the measures taken or
proposed, and a contact point.

**The 72 hours count from awareness**, i.e. from the moment there is a reasonable degree of certainty that a breach
happened, not from when the investigation ends. Write that moment in the timeline.

**Informing the people affected (Art. 34) — criteria.** Assume **high risk**, and plan to inform them in clear
language (Polish, with a short version a child understands), when any of these hold:

- children's data are involved (most Vereino members are minors);
- financial data (payments, bank account numbers, transfer titles) or national ids (PESEL) are involved;
- the data allow identity theft, fraud, discrimination, or reveal where a child is at a given time (schedules,
  addresses, guardian contacts);
- the data reached an unknown or hostile party, or many people.

Informing them is **not** required when the data were unintelligible to the recipient (e.g. an encrypted dump whose
key was not compromised), when later measures removed the high risk, or when it would take disproportionate effort —
then a public communication of equal effect replaces it (Art. 34(3)).

**The breach register.** Every incident that touched personal data is entered — **notified or not** — with: an id, when
it happened and when it was noticed, what happened, the categories and approximate number of people and records, the
consequences, the measures taken, whether UODO and the people were notified (when, reference) or why not, and who
decided. The register lives in `docs/compliance/breach-register.md` (compliance pack, E19) and holds **no personal
data**: numbers and categories only, never names.

**Containment first**: revoke leaked keys and tokens, rotate secrets (`JWT_SECRET`, database password, bucket keys),
remove the exposure, re-run the [lock-down checklist](deploy.md#lock-down-checklist) when a GitHub token, a host
account or a setting was involved, and keep the evidence (container logs rotate by size and journald keeps 30 days —
export the relevant lines into the incident note right away, without personal data).

## Service level objectives (pilot, S15.6)

| Objective | Target | Measured by |
|---|---|---|
| Availability of the app | 99.5 % over 30 days (error budget ≈ 3.6 h) | uptime monitor, `/api/healthz` check |
| Stripe webhook endpoint | 99.9 % over 30 days | Stripe's webhook delivery log (the host keeps no per-request log, DD-H17) |
| E-mail sending | attempted within 5 min of its trigger | dispatch outbox; worker heartbeat |
| Alerting | both maintainers alerted within 5 min of an outage | ENG-TEST-08 |
| Restore time (RTO) | ≤ 60 min on the same host; ≤ 4 h onto a fresh VPS (J-H04) | restore drills (E18-S03, DRILL-H01) |
| Data loss (RPO) | ≤ 24 h (nightly backup, no PITR — Q-H04) | restore drills |
| Support | best effort in Polish working hours; response within 1 working day | — |

When the 30-day error budget is spent, only fixes are deployed until a postmortem is written.

## After the incident

- SEV1 and SEV2 get a **blameless postmortem** within 5 working days: summary, impact (people, duration, data), the
  UTC timeline, root cause, what went well, what went badly, and action items each with an owner and a date. File the
  action items as tracker issues.
- Close the breach register entry with the final facts and decisions.
- If an alert came late, did not come, or woke someone for nothing, change `monitoring.md` in the same week.
