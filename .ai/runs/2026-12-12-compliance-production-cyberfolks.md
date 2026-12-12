# Compliance pack: production on the cyber_Folks VPS, Vereino sp. z o.o. as the host

- **Trigger:** owner task (cezar quick-task, 2026-12-12), docs only. Refs #856, #934.
- **Branch:** `docs/compliance-production-cyberfolks` (from `origin/main` 0356af733).
- **Sources:** D-047 (`.ai/specs/research/decisions/D-047-own-vps-at-cyber-folks-instead-of-railway.md`),
  `docs/ops/vps.md`, `docs/ops/monitoring.md` (*Logs*: Docker `local` driver 20 MB × 5 files per container, journald
  at most 1 GB and 30 days, DD-H17), the owner decision on #856 of 2026-11-27 (B-007: the DPAs with clubs are signed
  by Vereino sp. z o.o. once it exists; no real club data before that).

## Goal

Align `docs/compliance/` with D-047 and B-007 as a factual alignment: production hosting is the own VPS at
cyber_Folks S.A. in Poland (data-centre location still to confirm, P-1c); Railway stays only where the text is about
today's staging with fictional data; the host (processor of the club) is Vereino sp. z o.o., not the product owner
personally. No legal conclusion, retention period or open owner/lawyer item changes.

## Steps and decisions

1. Duplicate guard: no other queued or running run for this task.
2. Grepped `docs/compliance/` for Railway, Hobby, the host and P-0/P-1 mentions.
3. `processors.md`: host row names Vereino sp. z o.o. (B-007); P-0 text and open item record the decided signer and
   stay open until the company signs; new register row **P-1c cyber_Folks S.A.** with region and transfer "to confirm
   (P-1c)" (the register's own rule: unconfirmed facts are marked *to confirm*); P-1 Railway row kept as staging only;
   Open Mercato and Vault "not recipients" lines point at the production VPS; P-1c open item says "complete the P-1c
   row" instead of "replace the P-1 row", since the row now exists.
4. `dpia.md`: section 1 *Hosting*, risk D-11 (Railway dropped, Resend stays, residual risk unchanged: medium until
   P-2a), action DP-1 (P-0, P-1c, P-2a/b, P-4, P-5).
5. `ropa.md`: controller and processor records name Vereino sp. z o.o.; transfers point at P-2a and P-1c; A14
   recipients `host, cyber_Folks`; security measures say the backup key is outside the host and Vault runs on the
   production VPS.
6. `retention.md` R16: application logs on the production VPS with the host's log rotation from `docs/ops`
   (period values copied from `monitoring.md`, DD-H17), replacing Railway Hobby's 7 days.
7. `README.md`, `breach-register.md`: the host and the pilot data gate items.
8. `asvs-checklist.md`, `asvs-requirements.md`: a note that rows naming Railway describe today's staging and are
   still to be re-assessed against the VPS; no row state changed (that would change an assessment, out of scope).
9. Left untouched: `sec-report-since-2026-11-29.*` (a dated historical report), `key-inventory.md` (already covers
   both Railway and the VPS), `legal-verification.md` and `data-subject-requests.md` (no hosting or host statement).

## Observation (not changed here)

The container logs rotate by size (20 MB × 5 files), not by age; on a quiet host they can be older than 30 days.
R16 states the facts as `docs/ops` records them; whether a time cap is needed is for the owner (S9.5).

## Files changed

`docs/compliance/{README,asvs-checklist,asvs-requirements,breach-register,dpia,processors,retention,ropa}.md`, this
log.

## Commands and results

See the PR body: `yarn verify`, `yarn guard`.

## Next steps

P-0 (DPA signed by Vereino sp. z o.o.) and P-1c (cyber_Folks data centre, processing agreement, certifications) stay
open; #856 stays blocked until then.
