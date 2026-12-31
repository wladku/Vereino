# Production go-live checklist

Every gate that stands between staging and the **first real club data on production**, in the order they can be
passed. Each row names who does it, what it waits for and the issue that tracks it. This page is a checklist: it adds
no decision. The decisions and the details live in the linked issues, specs and runbooks; when one of them changes,
update this page in the same PR.

Source: gap analysis P4 (`.ai/analysis/2026-12-19-gap-analysis.md`), epic E55 (#1758), story E55-S02 (#1762); G-0
and G-18 from gap analysis round 5, P55 (`.ai/analysis/2026-12-30-gap-analysis-round-5.md`, #2133). State as of
2026-12-30. The example club is the fictional **KS Victoria**.

## How to read it

- **Who:** *owner* = the product owner, acting for Vereino sp. z o.o. (registered on 2026-12-22); *agent* = an
  autonomous run (`cezar`) that picks the issue up when the owner removes `blocked` and adds `cezar`; *lawyer*;
  *tester* = the external penetration tester.
- **Waits for:** the gate ids (`G-…`) of this page that must be passed first, plus any outside event.
- A gate is passed when its issue records the evidence (a run log, a drill record, an owner comment). Tick the box here
  in the same PR that links that evidence.
- Rows marked **(parallel)** wait for nothing on this page and can start at any time.

## Stage 0 — the company

| ✓ | Gate | Who | Waits for | Tracked in |
|---|---|---|---|---|
| [x] | **G-0 Found Vereino sp. z o.o. (B-007).** Passed on **2026-12-22**: the company is registered. It is the processor of the club and the party that buys the hosts and signs every agreement. Those steps are not part of G-0; each stays under the gate that needs it: the host's processing agreement under G-8, Meta's business verification under G-13, the data processing agreement with each club under G-15. | owner | — | owner decisions of 2026-11-27 on #856 and of 2026-12-08 / 2026-12-17 on #955; [`processors.md`](../compliance/processors.md) P-0 |

Issues parked (`blocked`) on G-0 alone can move now: the owner removes `blocked` and adds `cezar` on the issues whose
next step is an agent's. An agent never removes `blocked`. Issues that also wait for another gate below stay parked
until that gate is passed.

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
| [ ] | **G-16 First real club data on production.** The club is created on production and its data loaded, following [`clubs.md`](clubs.md) and the release stages of [`deploy.md`](deploy.md) → *Production release*. | owner | G-4, G-6, G-9…G-12, G-15, G-18 (G-13 only if the club uses social sign-in) | — |

## Production switches

A lawyer item (G-5, and the later-release items of
[`legal-verification.md`](../compliance/legal-verification.md#items-for-the-lawyer)) blocks the production use of a
feature, not its build. G-18 says what turns each such feature on in production once its item is answered, and who
does it. It adds no legal conclusion: the answer stays the lawyer's and the decision to switch on stays the owner's.

| ✓ | Gate | Who | Waits for | Tracked in |
|---|---|---|---|---|
| [ ] | **G-18 Production switches.** Every switch in the tables below is in its listed production state at the first production deploy, and each one is changed only after its lawyer item is answered and the owner decides. A switch turned on later is recorded here in the PR that links the answer. | owner | G-9 | this page; [`deploy.md`](deploy.md) → environment variables |

**Instance switches** (an environment variable on production; the owner sets it and approves the deploy, as every
production change):

| Lawyer item | Feature | Setting | Production until answered | Who turns it on |
|---|---|---|---|---|
| P-0, Q-PR09 | the lapse rule of a pilot that ends without a decision | `VEREINO_PILOT_LAPSE_RULE=on`, app and worker ([`clubs.md`](clubs.md)) | unset (off) | owner |
| Q-OE11 | sign-up to open events | `OPEN_EVENTS_SIGNUP_PRODUCTION` (a true value) on a host with `VEREINO_ENVIRONMENT=production`; staging always runs sign-up | unset (off) | owner |
| Q-GA02 | one guardian account across clubs | `VEREINO_ACCOUNT_LINKS` (a true value), and only with `VEREINO_CLUB_DOMAIN` set | unset (off) | owner |
| Q-WP08 | web push | `VEREINO_WEB_PUSH=on` after the VAPID pair is set up ([`web-push.md`](web-push.md)) | unset (off) | owner |
| Q-VD04 | volunteer duties | `VEREINO_DUTIES=on`, app and worker ([`deploy.md`](deploy.md)) | unset (off); clubs' saved settings are kept | owner, then each club's administrator switches duties on for the club |
| E53 (Q-FI06) | the one reminder to families who have not joined | `VEREINO_INVITATION_REMINDERS=on`, worker ([`deploy.md`](deploy.md)) | unset: the job counts and sends nothing | owner; the club setting *Reminder to families who have not joined* (default 5 days) stays the club administrator's |
| L-CF1, L-CF2 | personal calendar feeds | `VEREINO_CALENDAR_FEEDS=on`, app ([`calendar-feeds.md`](calendar-feeds.md)) | unset (off) | owner, after the owner's check **TEST-CF08** on staging passes: a guardian's and a coach's feed subscribed in Google Calendar on Android, Apple Calendar on iOS and Outlook on iOS and Android, a cancelled and a moved session seen after each client's refresh, the refresh times recorded in a run log (open; spec [`2026-12-19-vereino-calendar-subscription-feed.md`](../../.ai/specs/implemented/2026-12-19-vereino-calendar-subscription-feed.md), AC-CF01; #2148) |
| Q-VS04 | the new app style | `VEREINO_STYLE_REFRESH=member` after phase 3 of the new app style, `all` after phase 4, app ([`deploy.md`](deploy.md)) | unset (`off`): the Open Mercato look | owner, after signing each phase off on staging ([spec](../../.ai/specs/2026-12-30-vereino-new-app-style.md), DD-VS08) |
| Q-O03, L-EX1, L-EX2, L-EX4 | the shared outline and exercise library | `VEREINO_LIBRARY_TENANT_ID` and `VEREINO_LIBRARY_ORGANIZATION_ID`; unset, the library answers 404 `library_not_configured` | unset (no library) | owner |
| L-EX3 | the starter base of exercises | the shell command `yarn mercato training starter-sync`, run in the library scope | not run | owner |
| L-FI01 | the fixture paste (fixture import phase 3) | not built yet; its spec plans `VEREINO_FIXTURE_PASTE` | — (off once built) | owner |
| D-027 | Google and Facebook sign-in | the production OAuth clients, `VEREINO_OAUTH_GOOGLE_*` and `VEREINO_OAUTH_FACEBOOK_*` | unset | owner, under G-13 |

**Club switches** (a setting each club saves in the panel; nothing to set on the instance):

| Lawyer item | Feature | Setting | Production until answered | Who turns it on |
|---|---|---|---|---|
| Q-LF04 | parent lifts | club settings › parent lifts (`lifts_enabled`, default off) | off in every club | the club administrator (`club_core.manage`), told by the owner when the notice text is approved |
| Q-J09 | online applications to a section (section sign-up phase 2) | the section's "accepts online applications" switch (`accepts_applications`, default off) | off in every section | the club administrator (`club_core.manage`), told by the owner when the information text is approved |

**No switch** (on in every club from the first production deploy that carries the code; the only way to hold one back
is not to deploy it, or a revert): participation declarations (Q-PD01, Q-PD02, Q-PD11), absence and injury notices
phase 2 (Q-AN05, Q-AN06), coach substitutions and hours (L-CS01…L-CS03), coach attendance statistics (Q-ST13), the
medical certificate expiry date (Q-O06), image consents and event pictures (OA-I1, OA-I2: draft texts in the
catalogs). All of them are on `main` today; no setting holds them back, only the order of the gates (G-5 and G-14
before G-16). The operator CRM (Q-CR05, Q-CR12) is not built yet; its spec keeps real contacts off production until
the answer.

## After the first club: the Play release

Not a gate for the first club's data; the Android app ships after production exists.

| ✓ | Gate | Who | Waits for | Tracked in |
|---|---|---|---|---|
| [ ] | **G-17 Google Play release.** GP-AC-01 (internal testing build on a real phone), GP-AC-03 (trusted club origins), GP-AC-09 (the reviewer signs in to the demo club on production), GP-AC-10 (notifications on Android 13+), the Play Console half of GP-AC-13 (listing matches, 18+); the lawyer answers Q-GP11 and Q-GP12 (Data safety and Vereino's role). | owner, lawyer | G-0, G-9, G-5 for Q-GP11/Q-GP12 | epic E40 #1118, #1119; `.ai/specs/2026-12-03-vereino-google-play-android-app.md`; [`android-release.md`](android-release.md) |

## Shortest path

G-0 (passed 2026-12-22) → G-1 → G-2 → G-3 → G-4 and G-8 → G-9 → G-10, G-11, G-12, G-18 → G-14 → G-15 → G-16, with
G-5, G-6 and G-7 run in parallel from today. The longest outside waits are the lawyer (G-5), the tester (G-4) and the
upstream release (G-6); start those first.
