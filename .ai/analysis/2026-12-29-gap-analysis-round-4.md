# Gap analysis, round 4: ranked next proposals (P39+) for the 2026-12-29 decision session

- **Date:** 2026-12-28, for the decision session of 2026-12-29 09:00 Europe/Warsaw. **Base:** `main` at `8b5dab768`.
- **Trigger:** issue #2089 (owner, 2026-12-28). It follows round 3 (`.ai/analysis/2026-12-26-gap-analysis-round-3.md`,
  #1961). **Nothing is filed and nothing is labelled.** The owner picks from this list, then the issues are filed.
- **Sources:**
  - `.ai/specs/product-brief.md`: Scope, *Later*, *Not doing*, open questions, riskiest assumptions, hypotheses, the
    stop criterion.
  - Every active spec in `.ai/specs/`, the specs that moved or changed since 2026-12-24, and their changelog folders.
  - The 72 decision records `.ai/specs/research/decisions/D-*.md` and their "Later" and "Not decided here" points, and
    `.ai/specs/backlog.md`.
  - The parked list on #24. Its last change is the refreshed table of 2026-12-20; nothing is new since round 3.
  - The 64 PRs merged since 2026-12-25 and the run logs `.ai/runs/2026-12-2[5-8]-*.md`, for "follow-up", "out of
    scope" and "not in this PR" notes.
  - The phone UX review round 4 (PR #1989), the test coverage review (`.ai/analysis/2026-12-25-test-coverage-review.md`),
    the help pages `docs/help/`, the drafts in `.ai/upstream/` and the lessons added since 2026-12-21.
  - The 55 open issues and 20 open PRs on 2026-12-28.
- **Extra focus (#2089):** the first club's first two weeks on the phone: errors, empty states, help, accessibility
  and recovery from mistakes.
- **What landed since round 3** and is not proposed again:
  - P24 spec close-outs round 3 (#2071), P25 next step for families who cannot be invited (#2070), P26 "families with
    an account" counter (#2069), P27 activation report by channel (#2072), P28 runbook with the bulk invitation
    (#2084), P29 Help link on the member profile with treasurer and coordinator guides (#2073), P31 CLI role
    withdrawal recorded (#2075), P32 7-day link in the first invitation (#2074), P33 group-chat text (#2076), P35
    handover reminder after 3 days (#2077);
  - E60 training outlines in the season plan and for the inspection, phases 1–3 (#2032, #2034, #2038) and fixes
    (#2036, #2044);
  - the security report findings (#1988, #1990, #2017, #2041, #2043), the phone fixes of UX review round 4
    (#2001–#2006, #2023), the authorization tests of the coverage review (#1992–#2000), the invited person's password
    page (#1991) and Open Mercato 0.11.0 (#1937).
- **In flight, not proposed:** P30 upstream draft (#2055, PR #2083), P34 copy the last squad (#2057), P36 brief
  refresh (#2056, PR #2081), the help pages after the 7-day link (PR #2086), #1932 (PR #2040).
- **Method:** the same as rounds 1–3. Three read-only passes: (1) the brief, #24 and the decision records; (2) the
  active specs and their changelogs; (3) the first two weeks on the phone, the recent PR bodies, run logs, help pages,
  upstream drafts and lessons. Each pass grepped the modules to confirm what is really missing. Every code claim
  behind a proposal was re-checked by hand (cited below). The `om-gap-analysis` batch engine was not used, for the
  reason given in round 1: it grades requirements against a `platform` profile, and this repository has none. No claim
  without a file, a spec id or an issue.
- **Size:** **S** = one PR. **M** = two or three PRs. **L** = a spec plus three or more phase PRs.
- **Company:** Vereino sp. z o.o. exists since 2026-12-22. Nothing below waits for it.
- **Privacy:** the only club named is the fictional example club **KS Victoria**. A real club is "the first club".
  No prices and no legal conclusions.

## Result in one paragraph

The onboarding path is closed and the first-week counters are in. What is left sits where a new club makes its first
mistakes: a wrong sheet, a session cancelled by mistake, cash recorded for the wrong child, a guardian who taps a used
link, an administrator whose reset does not help. Most of it is copy, help and small additive changes.
**Work Cezar can do alone (rank 1–8):**
- spec close-outs round 4 (the season plan spec still says "nothing is built");
- the help guides catch up with training outlines and a "Fixing a mistake" section in every guide;
- recovery texts on the phone: who can restore a cancelled session, who reverses wrong cash, a sign-in link on a used
  invitation;
- the import template gets the second guardian's columns;
- a "training schedule" step in "Start of the club", before the families are invited;
- the declaration share per group, the second half of the brief's A01 test;
- a "possible duplicate" warning when a person is added by hand;
- Today shows the handovers waiting more than 3 days.

**Work that waits on the owner first (rank 9–14):** the second-factor reset that also lifts the wrong-code pause, a
coach's "remind who has not answered", undo of a whole people import or bank statement, the brief facts #2081 leaves,
and bounced invitation e-mails.

## Ranked proposals

Columns: **Ask First** = migrations, new routes or contracts, dependencies, security or money rules. **Lawyer** = an
item for the lawyer table. **Club** = needs a real club before it can be built or finished.

| Rank | Proposal | Kind | Size | Ask First | Lawyer | Club |
|---|---|---|---|---|---|---|
| 1 | P39 Spec close-outs, round 4 | docs | S | none | no | no |
| 2 | P40 Help guides: training outlines, the counter's name and "Fixing a mistake" | docs | S | none | no | no |
| 3 | P41 Recovery texts on the phone: cancelled session, wrong cash, used invitation link | UI text | S | none | no | no |
| 4 | P42 The import template has the second guardian's columns | UI, template | S | none | no | no |
| 5 | P43 "Start of the club" asks for the training schedule before the families are invited | feature | S | additive key on an existing route | no | no |
| 6 | P44 The declaration share per group (A01, second half) | feature | S | additive field or parameter on an existing route | no | no; real numbers need a club |
| 7 | P45 A "possible duplicate" warning when a person is added by hand | feature | S–M | maybe one read route | no | no |
| 8 | P46 Today shows the cash handovers waiting more than 3 days (D-042) | UI | S | none (owner nod on a D-042 open point) | no | no |
| 9 | P47 The second-factor reset also lifts the wrong-code pause | security fix | S | a security rule (DD-2F05) | no | no |
| 10 | P48 The coach reminds only the families who have not answered | feature | M | new command and route | no | no |
| 11 | P49 Undo a committed people import | feature | M | new command and route | no | no |
| 12 | P50 Undo a whole bank statement import | feature | M | new route; a money rule | no | no |
| 13 | P51 Brief: the stale facts PR #2081 leaves | docs | S | none (protected contract: owner nod) | no | no |
| 14 | P52 Bounced invitation e-mails show under "What to fix" | feature | M | migration, new public route, webhook secret | no | no |

### P39 — Spec close-outs, round 4 (rank 1)

One docs PR, as P15 and P24 did:

| Spec | Proposed change | Evidence |
|---|---|---|
| `implemented/2026-12-26-vereino-season-plan-and-inspection-pack-for-outlines.md` (D-073) | Remove the banner "This spec is design-only: nothing is built in its PR" (`:6`) and "*Proposed, not built.*" (`:21`). Status line and folder are right; the spec has no checkbox criteria. | Phases 1–3 merged (#2032, #2034, #2038) with fixes #2036 and #2044; tests `training/TEST-SP00`…`TEST-SP15`. |
| `.ai/specs/capabilities/training-outlines.md` | Add the scenarios "plan opens at the current week" (#2035) and "outline detached from a removed session" (#2042). | The spec has them (`:167-169`, `:201-204`); the capability file has neither. Tests `training/ISSUE-2035-…` and `training/ISSUE-2042-…`. |
| `2026-12-08-vereino-grant-settlement.md` | Add the "Moved to Enterprise (D-063)" banner that the usage statistics and CRM specs carry, or archive it. | The status line still reads "Draft — … Waits for the owner's answers" (`:4`), while epic E41 #1344 closed on 2026-12-19 as built in the Enterprise package. |
| `implemented/2026-12-19-vereino-family-invitations-after-import.md` | One changelog file each for #2069, #2072, #2076 (and #2084). | Its changelog folder has rows for #2046, #2047 and #2049 only. |

- **Housekeeping for the owner (no PR):** epics #1756 (E53), #1757 (E54) and #2025 (E60) have every story closed;
  #1664 is fixed by #2041. Closing issues is the owner's, not part of this PR.
- **Ask First / lawyer:** none.

### P40 — Help guides: training outlines, the counter's name and "Fixing a mistake" (rank 2)

- **Gap:**
  - The coordinator guide calls the counter **Families joined** (`docs/help/en/coordinator-launch-week.md:42`, and the
    Polish page); since #2069 the screen says "Families with an account" (`people/i18n/en.json:1328`).
  - The coach guide (`docs/help/en/coach-at-training.md`) never names training outlines, the season plan, the
    inspection pack or the call-up; the coordinator guide's day 6 (`:54-58`) covers only the review. The run log of
    #2051 says the guides leave out season plans (`.ai/runs/2026-12-28-issue-2051-help-link-member-profile.md:51`).
  - No guide says how to fix a mistake. The buttons exist: Cancel import, Delete person (refusal reasons in
    `people/components/ErasurePanel.tsx:77-103`), Change e-mail (re-sends and revokes old links, #2013), Block an
    invited account (`people/components/AccountPanel.tsx:273-280`), Reset second factor, Reverse a payment
    (`payments/i18n/en.json:376`), Restore a skipped transfer, withdraw an absence or duty.
- **Why now:** the guides exist so the operator need not be on call in the first weeks; these are the questions of
  those weeks.
- **Smallest slice:** fix the label in both languages, add an outlines and season plan section to the coach guide and
  the plan overview and pack to coordinator day 6, and a short "Fixing a mistake" section in each of the five guides,
  naming the existing buttons only.
- **Order:** after PR #2086 merges; it edits the same ten files.
- **Ask First / lawyer:** none.

### P41 — Recovery texts on the phone (rank 3)

- **Gap:**
  - A coach may cancel a session (`activities/api/occurrences/[id]/cancel/route.ts:19`, `activities.coach`), but
    restore and reopen need `activities.manage` (`…/restore/route.ts:13`, `…/reopen/route.ts:13`). The `/club`
    cancelled alert offers no action and does not say who can fix it
    (`activities/components/club/ClubSessionPage.tsx:493-497`, `ClubAttendancePage.tsx:490-497`); a closed list says
    only "can no longer be changed here" (`activities/i18n/en.json:95`).
  - A coach who records cash for the wrong child or amount cannot reverse it (`payments/api/payments/[id]/reverse/route.ts:14`,
    `payments.manage`), and the success text says only "hand it over to the treasurer" (`payments/i18n/en.json:1119-1122`).
  - A guardian who already set a password and taps the e-mail link again sees "ask your coach or the club office for
    a new link" (`people/frontend/club/i/[token]/page.tsx:58-75`), with no Sign in or Forgot password link.
- **Why now:** each is a phone call to the coach or the operator in week one that a sentence avoids.
- **Smallest slice:** catalogue texts in both languages: "Cancelled or closed by mistake? The coordinator or the club
  administrator can restore it"; "Wrong child or amount? Ask the treasurer to reverse receipt {receipt}"; and "Already
  set your password? Sign in" plus "Forgot password?" on every invalid invitation state (it reveals nothing about the
  person, REQ-IL04). Grep `packages/app/.ai/qa/tests` for the testids first.
- **Ask First:** none. Letting a coach restore their own session or reverse their own cash before handover changes
  who may call a route (question 4); it is not in this slice.

### P42 — The import template has the second guardian's columns (rank 4)

- **Gap:** the template lists only `guardian1.*` (`people/lib/import-template.ts:8-19`), although the mapping takes
  `guardian2` (`people/lib/import-mapping.ts:5-8`) and the runbook promises "up to two guardians in columns"
  (`docs/ops/clubs.md`, step 5). The hint names only "the parent's name, e-mail and phone" (`people/i18n/en.json:1226`).
  The template was the fix after a real import went wrong (`.ai/runs/2026-12-20-issue-1797-people-import-template.md:3`).
- **Why now:** E53 invites each guardian; a second parent missing from the sheet becomes a "Shared e-mail" row to fix
  by hand.
- **Smallest slice:** four `guardian2.*` columns, the hint in both languages, the unit test and the ISSUE-1797 test.
- **Ask First / lawyer:** none.

### P43 — "Start of the club" asks for the training schedule first (rank 5)

- **Gap:** the start steps go groups → families → families invited → fees → coaches → club page, with no schedule step
  (`packages/core/src/club-start-steps.ts:66-78`; modules `:8`, no `activities`). The runbook §5 and the
  administrator guide have none either, while the coordinator guide plans the schedule before the invitations
  (`docs/help/en/coordinator-launch-week.md:27`, `:40`). A guardian who activates into an empty calendar is the
  first-week failure of A01 (`product-brief.md:373`).
- **Smallest slice:** a `schedule` step (each active group has a planned series) answered by an `activities`
  contributor, placed before `families_invited`; runbook §5 and the administrator guide in both languages.
- **Ask First:** an additive key in `GET /api/club_core/start-checklist` (read `BACKWARD_COMPATIBILITY.md`). No
  migration, no club job.

### P44 — The declaration share per group (rank 6)

- **Gap:** the brief's A01 test invites one group's families, then records how many activated and "how many declared
  for the next session in Vereino" (`product-brief.md:373`). Activation is built (#2050, `people/cli.ts`); the
  declaration share is per section only (`activities/services/declaration-share.ts:1-6`, rows by `sectionId`).
- **Why now:** the first club invites in January; the per-group count is the test's other half.
- **Smallest slice:** a counts-only group breakdown under each section row with the same rules, and a line in the
  runbook's "How the families activated".
- **Ask First:** an additive field or optional parameter on an existing route. No migration.

### P45 — A "possible duplicate" warning when a person is added by hand (rank 7)

- **Gap:** adding a person refuses only a duplicate PESEL or external id (`people/commands/persons.ts:51-91`). A name,
  birth date, e-mail and phone matcher exists (`people/lib/duplicate-candidates.ts`, service
  `people.duplicateCandidates`), but only sign-up uses it (`enrolment/commands/applications.ts`). There is no merge.
- **Why now:** in the first weeks the office adds the children the import missed, and a second record of a child
  splits attendance and fees.
- **Smallest slice:** a warning, not a block, on the panel person form and the add-guardian flow, with links to the
  candidates.
- **Ask First:** if the preview needs a new read route. No migration.

### P46 — Today shows the cash handovers waiting more than 3 days (rank 8)

- **Gap:** D-042 lists "what the dashboard shows" for old pending handovers as not decided
  (`research/decisions/D-042-coach-starts-cash-handover-treasurer-confirms.md:48`); #2077 built the reminder and left
  this half out (`.ai/runs/2026-12-28-issue-2053-cash-handover-reminders.md:44`). The Today row already reads pending
  handovers (`payments/widgets/injection/club-today-cash-handovers/widget.client.tsx:44`), and the threshold exists
  (`payments/lib/cash-handovers.ts:133`).
- **Smallest slice:** "n waiting more than 3 days" on the existing row; a pure helper with tests.
- **Ask First:** none technically; the owner nods on closing the D-042 point (question 5).

### P47 — The second-factor reset also lifts the wrong-code pause (rank 9)

- **Gap:** after too many wrong codes sign-in pauses for up to 24 hours and the message says "your club administrator
  can see this" (`foundation/i18n/en.json:92`). The administrator's reset deletes the identity links and sessions only
  (`foundation/commands/second-factor.ts:97-98`); the failure counter (`failedCodesKey`) is touched only in
  `foundation/services/second-factor/challenge.ts:125`, `:154`. A treasurer reset after a typo still waits.
- **Smallest slice:** the reset also clears that user's failure counter; or, if the owner keeps the pause, the message
  says that the administrator cannot shorten it.
- **Ask First:** a security rule (DD-2F05, `implemented/2026-11-26-vereino-staff-second-factor.md:95`): question 6.

### P48 — The coach reminds only the families who have not answered (rank 10)

- **Gap:** the brief's problem is that parents forget to confirm and the coach phones (`product-brief.md:103`, `:134`).
  The only reminder is the evening e-mail for tomorrow (`activities/lib/club-jobs.ts:18-20`); the coach sees "No
  answer" (`activities/i18n/en.json:101`) but can message only a whole section, group or session
  (`communication/lib/member-inbox.ts:32`).
- **Smallest slice:** "Remind who has not answered" on one session's list: the existing personal declaration link to
  the unanswered families of that session, at most once per session.
- **Ask First:** a new command and route.

### P49 — Undo a committed people import (rank 11)

- **Gap:** an import commit is not undoable as a whole (`people/commands/imports.ts:23-25`); cancel works only before
  the commit; delete refuses a person with a guardianship or membership (`people/lib/erasure-rules.ts:105-106`). A wrong
  or double sheet leaves families that can only leave by departure. The import rows keep what they created
  (`people/data/entities.ts:503-516`).
- **Smallest slice:** "Undo import" while none of the created people has an account or any history outside the import,
  through the owning modules' commands, otherwise a list of reasons. The pattern is the fixture-import undo (#1931).
- **Ask First:** a new command and route. No migration.

### P50 — Undo a whole bank statement import (rank 12)

- **Gap:** undo works one transfer at a time (`payments/api/bank-transactions/[id]/undo/route.ts`), each goes back to
  "To confirm", and the import can then never be deleted (`payments/api/bank-imports/[id]/route.ts:45-46`,
  `bank_import_has_bookings`).
- **Smallest slice:** "Undo this import": reversing entries for each booking through the existing undo handler
  (`payments/commands/bank.ts:440`), transfers marked skipped.
- **Ask First:** a new route and a money rule. A new skip reason would be a contract change; `other` avoids it.

### P51 — Brief: the stale facts PR #2081 leaves (rank 13)

- **Gap:** after #2081, the brief still says the second presentation "is planned for 2026-11-27" (`:80`, `:447`,
  `:454`); the Definition of Ready says the event photos need a spec (`:21`, `:435`), they are built; the club spec
  "phase 1 ready" (`:33`); "no gathering time" (`:174`), it exists (`activities/data/entities.ts:149-151`); Q06 asks who
  invoices clubs (`:412`), now an owner action since the company exists; the A01 test still names the D44 links
  (`:373`), the channel is now the E53 e-mail.
- **Smallest slice:** a follow-up to #2081, after it merges.
- **Ask First:** none, but the brief is a protected contract: the owner nods first.

### P52 — Bounced invitation e-mails show under "What to fix" (rank 14)

- **Gap:** nothing reads a bounce (no `bounce` handling in `packages/app/src/modules`); `docs/ops/email.md:34` sets up
  only the Return-Path record; the platform keeps no message id (`.ai/upstream/2026-12-22-send-email-message-id.md`).
  A mistyped imported address stays "invited" for good in the counter and in `people invitations status`.
- **Smallest slice:** a signed Resend `email.bounced` webhook matched by recipient, marking that guardian under
  "What to fix" on the bulk invitation page.
- **Ask First:** a migration, a new public route and a webhook secret in the key store. No lawyer item: the e-mail
  processor is already in the register.

## Not proposed

### Enterprise (private repository, D-063)

Named only: D-057, D-058, D-062, D-064, D-067, D-070, the D-060/D-061 weekly-use measure, D-068 board reports, the
grant settlement module; filed as E41–E47, E50, E59 and #1958.

### Parked or decided (no new evidence)

- **P21–P23, P37, P38:** parked until the first club's first month. Nothing new.
- **Social sign-in share** (`2026-10-27-vereino-social-sign-in.md:20`): only meaningful once #849 puts Google live.
- **Persisted "activated via" channel** (`.ai/runs/2026-12-28-issue-2050-invitation-status.md:54`): round 3 kept it
  until the counts prove insufficient; no real counts yet.
- **The rest of call-up phase 3** (reserves, guests, lift flags): each needs a spec revision; #2057 is in flight.
- **Parked on #24:** online payment for renters, receipts and invoices (KSeF), a club's own domain, an iPhone app.

### Checked and fine

Wrong e-mail on an invited guardian (Change e-mail, #2013), withdrawing a wrong invitation (Block), charge fixes
(generation undo, reverse, cancel, change payer), a wrong child signed up (public withdraw), memberships,
guardianships and roles (undoable), Forgot password, lost second factor (administrator reset and CLI), every error
code's message in en and pl, icon buttons and images with names, the collapsed breadcrumb (Open Mercato 0.11.0).

### Owner and external items (no builder story)

- Lawyer: Q-FI06 (reminders in production), L-CF1…L-CF3, L-FI01, L-EX3 (`docs/compliance/legal-verification.md`).
- Owner device or data checks: the call-up push on a device, TEST-CF08, the season plan migrations on a copy of the
  sandbox data (`.ai/runs/2026-12-26-issue-2027-season-plan.md:61`), DD-FI11 timing review, the #2054 upstream choice.
- A real club: Q-FI04 paste sample, V-O1, V-O2, SZSP (#1016), the A01 threshold.
- Engineering and infrastructure gates: #855, #856, #732, #740, #934, #1118.

### Already in an open issue or PR

#2025, #2033, #2045, #2055, #2056, #2057, #1932, #1958, #1779, #1756, #1757, #1690, #1664, #1331, #1044, #849, #852,
#853, #649, #648, #560 and the open epics; PRs #2040, #2081–#2088 and the dependency updates.

## Questions for the owner

Each question has a recommended answer and a one-line reason, for the auto-decide pass and the session.

1. **Approve P39–P46 as the next Cezar set, in this order?**
   **Recommended: yes.** All are S (P45 S–M), need no migration, lawyer or club, and target the first club's first
   weeks.
2. **P40: wait for PR #2086 before editing the help guides?**
   **Recommended: yes.** Both edit the same ten files; one after the other avoids a conflict.
3. **P43: may the start checklist gain a `schedule` step owned by `activities`, before "Families invited"?**
   **Recommended: yes.** It is an additive key, and families who activate into an empty calendar are the first-week
   risk.
4. **P41: texts only now, and keep "a coach restores their own session or reverses their own cash" for later?**
   **Recommended: yes, texts only.** It changes no permission, and real requests from the first club will show whether
   coaches need more.
5. **P46: close D-042's dashboard point with "n waiting more than 3 days" on Today?**
   **Recommended: yes.** It reuses the 3 days chosen for the reminder and adds no job or route.
6. **P47: should the administrator's second-factor reset lift the wrong-code pause?**
   **Recommended: yes.** The reset already proves the administrator's decision, and the pause otherwise locks out a
   treasurer for a day after a typo.
7. **P48: approve a coach's "remind who has not answered", at most once per session?**
   **Recommended: yes.** It is the brief's named problem, and the once-per-session limit keeps it from becoming spam.
8. **P49 and P50: build the whole-import undo for people first, and the bank statement undo only on request?**
   **Recommended: people first.** A wrong family sheet is the likelier first-week mistake; the bank undo touches money
   and per-transfer undo already exists.
9. **P51: follow #2081 with the remaining stale brief facts?**
   **Recommended: yes, after #2081 merges.** Agents read the brief first, and the dates and "needs a spec" notes
   mislead them.
10. **P52: build bounce handling now, or after the upstream message id lands?**
    **Recommended: after the first club's first send.** It needs a migration and a public route; the first send will
    show how many addresses bounce.
