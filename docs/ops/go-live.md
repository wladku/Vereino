# Production go-live checklist

Every gate that stands between staging and the **first real club data on production**, in the order they can be
passed. Each row names who does it, what it waits for and the issue that tracks it. This page is a checklist: it adds
no decision. The decisions and the details live in the linked issues, specs and runbooks; when one of them changes,
update this page in the same PR.

Source: gap analysis P4 (`.ai/analysis/2026-12-19-gap-analysis.md`), epic E55 (#1758), story E55-S02 (#1762). State
as of 2026-12-19. The example club is the fictional **KS Victoria**.

## How to read it

- **Who:** *owner* = the product owner, acting for Vereino sp. z o.o. once it exists; *agent* = an autonomous run
  (`cezar`) that picks the issue up when the owner removes `blocked` and adds `cezar`; *lawyer*; *tester* = the
  external penetration tester.
- **Waits for:** the gate ids (`G-…`) of this page that must be passed first, plus any outside event.
- A gate is passed when its issue records the evidence (a run log, a drill record, an owner comment). Tick the box here
  in the same PR that links that evidence.
- Rows marked **(parallel)** wait for nothing on this page and can start at any time.

## Stage 0 — the company

| ✓ | Gate | Who | Waits for | Tracked in |
|---|---|---|---|---|
| [ ] | **G-0 Found Vereino sp. z o.o. (B-007).** It buys the hosts, signs every agreement (the host's processing agreement, the data processing agreement with each club), goes through Meta's business verification and is the processor of the club. No real club data is processed before it exists. | owner | — | owner decisions of 2026-11-27 on #856 and of 2026-12-08 / 2026-12-17 on #955; [`processors.md`](../compliance/processors.md) P-0 |

Almost every issue below is parked (`blocked`) on G-0. After G-0 the owner removes `blocked` and adds `cezar` on the
issues whose next step is an agent's.

## Stage 1 — staging on the VPS, then the outside checks

| ✓ | Gate | Who | Waits for | Tracked in |
|---|---|---|---|---|
| [ ] | **G-1 Staging VPS and the deploy path.** Owner actions O-1…O-4 (plans, buy the staging VPS, DNS, GitHub environments, GHCR, Tailscale), then the phase 3 exit gate: two `main` commits deployed by CI, a failing deploy leaves the previous release serving, DRILL-H02 recorded. The repository part is merged. | owner, then agent for the records | G-0 | #955 (epic #934); [`vps.md`](vps.md) → *Owner actions of phase 3*, *Exit gate of phase 3* |
| [ ] | **G-2 Backups and monitoring on the host.** O-5 (backup bucket provider P-4, bucket and key) and O-6 (uptime monitor P-5, checks and heartbeats; staging runs today from the build host, the vendor is chosen with the company), timers and `host-check.env` on the host, a forced disk alert on both maintainers' phones, DRILL-H01 (restore onto a fresh VPS) with its RTO. The repository part is merged (#957). | owner, then agent for the records | G-1 | #956; [`backups.md`](backups.md), [`monitoring.md`](monitoring.md) → *Owner checklist* |
| [ ] | **G-3 Staging moves to the VPS, Railway is removed.** KS Victoria loaded on the VPS staging, O-7 (DNS of `*.staging.vereino.org` to the VPS), DRILL-H03 (smoke check, two club hosts, the bare domain, an unknown label gets no certificate), O-8 (delete the Railway project, cancel the plan), then the PR that removes the Railway files and runbook sections. | owner (O-7, O-8), agent (runbook, drill record, removal PR) | G-1, G-2 | #1037 |
| [ ] | **G-4 External penetration test of staging.** The owner picks the tester, budget and date and writes the rules of engagement (staging only, fictional data, written scope and contact); every high or critical finding is fixed, or accepted in writing, before real data; a redacted summary goes to `docs/compliance/`. The internal part is done (#807; its high finding #806 fixed in #827). | owner, tester; agent for fixes | G-3 (owner decision of 2026-12-05: after staging runs on the VPS) | #743 |
| [ ] | **G-5 Lawyer items for the first production club.** Every lawyer item that blocks the first production club (image consents, the medical date, the processing agreement and the lapse rule, the privacy notice naming Google and Facebook, applications, open events, declarations) answered and its draft texts approved. **(parallel)** | owner, lawyer | — (one consultation, owner decisions of 2026-12-02 on #787 and #918) | [`legal-verification.md`](../compliance/legal-verification.md#items-for-the-lawyer) → *Items for the lawyer*, consolidated by E55-S01 (#1761) |
| [ ] | **G-6 Erased people leave no data in old audit rows.** New audit rows are clean since #1667. Left (owner decision of 2026-12-16, option A): once an Open Mercato release ships `ActionLogService.stripForResources` and it is installed, `people.persons.anonymize` strips the person's earlier rows and snapshots, and the owner runs the one-off `people audit-strip --anonymized`. Must land before real data. **(parallel)** | agent (build), owner (run the one-off) | the upstream release (`.ai/upstream/2026-12-16-audit-rows-keep-erased-subject-data.md`) | #1664 |
| [ ] | **G-7 Delete the synthetic test club on staging.** The owner runs `club_core delete-club --slug test-bramka` on staging on or after 2027-01-08; the single-club restore drill already passed (#1524). Closes the many-clubs exit gates. **(parallel)** | owner, then agent for the record | 2027-01-08 | #852 |

## Stage 2 — the production host

| ✓ | Gate | Who | Waits for | Tracked in |
|---|---|---|---|---|
| [ ] | **G-8 The host's processing agreement and the processor register.** O-9 (D-047 point 8): confirm the data centre in Poland, conclude cyber_Folks' processing agreement, record its certifications; then reopen PR #1097 (placeholders for O-9, `do-not-merge`), fill it and merge it. | owner, then agent | G-0, G-3 | #1038; [`processors.md`](../compliance/processors.md) P-1c |
| [ ] | **G-9 Production VPS and first deploy.** O-10 (buy the production VPS), O-11 (DNS of `app.vereino.org`, `vereino.org`, `*.vereino.org`), O-12 (the owner approves the first production deploy in the release window); *Lock down production* done; the deploy, DRILL-H01 on production backups and DRILL-H02 recorded in a run log. | owner, agent for the records | G-8 | #1038; [`vps.md`](vps.md), [`deploy.md`](deploy.md) → *First deploy of a new environment*, *Lock down production* |
| [ ] | **G-10 Key store cutover on production.** Production runs `VEREINO_KEY_STORE=vault` with no fallback secret (AC-K02), a dump restores with its Vault snapshot and the drill after a rotation is recorded (AC-K04), the key inventory is complete (AC-K06). Staging runs on Vault since 2026-12-12. | owner, agent for the records | G-9 | #740; [`key-store.md`](key-store.md) → *Cutover of an environment*; [`key-inventory.md`](../compliance/key-inventory.md) |
| [ ] | **G-11 No default super-administrator on production.** At the first production deploy, check that no default super-administrator (the platform seed on the `acme.com` domain) or derived demo account exists and that the password policy variables are set; ASVS V6.3.2 → met. Staging passed on 2026-12-05 (#1197). | owner, agent for the record | G-9 | #747; [`deploy.md`](deploy.md) → *Default account check*, *Password policy* |
| [ ] | **G-12 Operational exit gate (ENG-AC-08…10).** ENG-TEST-08…13 on staging and the deploy ones on production: the boot checks of a missing variable and an empty `DATABASE_URL`, the headers smoke, PostgreSQL and Redis stopped with the alert times, and the restore drill with RTO and RPO in [`restore-drills.md`](restore-drills.md). Needs the production uptime monitor (P-5, chosen with the company). | owner, agent | G-2, G-9 | #855 |
| [ ] | **G-13 Social sign-in in production.** Facebook App Review, business verification, Live mode, and Meta's privacy policy and data-deletion URLs on `app.vereino.org`; the production Google OAuth client. Both providers already work on staging (#1525). | owner | G-0, G-9 | #849 |

## Stage 3 — sign-off and the first club

| ✓ | Gate | Who | Waits for | Tracked in |
|---|---|---|---|---|
| [ ] | **G-14 The compliance pack is approved and dated (ENG-AC-11).** The owner approves and dates every document listed in [`docs/compliance/README.md`](../compliance/README.md) after the lawyer's review; P-2a (Resend's transfer mechanism) closed, P-1a and P-1b (Railway) closed as not applicable by G-8, P-0 stays open until G-15. | owner, lawyer | G-4, G-5, G-8 | #856 |
| [ ] | **G-15 The club's data processing agreement.** Vereino sp. z o.o. signs the DPA with the first club (P-0, ENG-Q-03). | owner, club board | G-0, G-14 | #856; [`processors.md`](../compliance/processors.md) P-0 |
| [ ] | **G-16 First real club data on production.** The club is created on production and its data loaded, following [`clubs.md`](clubs.md) and the release stages of [`deploy.md`](deploy.md) → *Production release*. | owner | G-4, G-6, G-9…G-12, G-15 (G-13 only if the club uses social sign-in) | — |

## After the first club: the Play release

Not a gate for the first club's data; the Android app ships after production exists.

| ✓ | Gate | Who | Waits for | Tracked in |
|---|---|---|---|---|
| [ ] | **G-17 Google Play release.** GP-AC-01 (internal testing build on a real phone), GP-AC-03 (trusted club origins), GP-AC-09 (the reviewer signs in to the demo club on production), GP-AC-10 (notifications on Android 13+), the Play Console half of GP-AC-13 (listing matches, 18+); the lawyer answers Q-GP11 and Q-GP12 (Data safety and Vereino's role). | owner, lawyer | G-0, G-9, G-5 for Q-GP11/Q-GP12 | epic E40 #1118, #1119; `.ai/specs/2026-12-03-vereino-google-play-android-app.md`; [`android-release.md`](android-release.md) |

## Shortest path

G-0 → G-1 → G-2 → G-3 → G-4 and G-8 → G-9 → G-10, G-11, G-12 → G-14 → G-15 → G-16, with G-5, G-6 and G-7 run in
parallel from today. The longest outside waits are the company (G-0), the lawyer (G-5), the tester (G-4) and the
upstream release (G-6); start those first.
