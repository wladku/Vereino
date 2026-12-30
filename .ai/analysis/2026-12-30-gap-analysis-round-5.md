# Gap analysis, round 5: ranked next proposals (P53+) for the 2026-12-31 decision session

- **Date:** 2026-12-30, for the decision session of 2026-12-31 09:00 Europe/Warsaw. **Base:** `main` at `5c2739c80`.
- **Trigger:** issue #2120 (owner, 2026-12-30). It follows round 4 (`.ai/analysis/2026-12-29-gap-analysis-round-4.md`,
  #2089). **Nothing is filed and nothing is labelled.** The owner picks from this list, then the issues are filed.
- **Sources:**
  - `.ai/specs/product-brief.md` after #2081 and #2115: Scope, *Later*, *Not doing*, open questions, riskiest
    assumptions, hypotheses, the stop criterion.
  - Every active spec in `.ai/specs/`, the specs changed since 2026-12-27 and their changelog folders, and
    `.ai/specs/capabilities/`.
  - The 72 decision records `.ai/specs/research/decisions/D-*.md` ("Later", "Not decided here", "Revisit"), and
    `.ai/specs/backlog.md`.
  - The parked list on #24. Its last change is still the table of 2026-12-20; nothing is new since round 4.
  - The 31 PRs merged since round 4's base `8b5dab768` (#2071–#2116) and the run logs `.ai/runs/2026-12-2[8-9]-*.md`
    and `2026-12-30-*.md`, for "follow-up", "open problems" and "next steps" notes.
  - The help guides `docs/help/`, the runbooks `docs/ops/clubs.md` and `docs/ops/go-live.md`, the drafts in
    `.ai/upstream/` and the lessons added since 2026-12-26.
  - The 46 open issues and 6 open PRs on 2026-12-30.
- **Extra focus (#2120):** the first club's first two weeks on the phone: errors, empty states, help, accessibility
  and recovery from mistakes.
- **What landed since round 4** and is not proposed again: P39 spec close-outs round 4 (#2104), P40 help guides
  (#2116), P41 recovery texts (#2107), P42 second guardian's columns (#2106), P43 schedule step (#2109), P44
  declaration share per group (#2108), P45 possible-duplicate warning (#2112), P46 old handovers on Today (#2110), P47
  second-factor reset lifts the pause (#2111), P48 coach reminds who has not answered (#2114), P49 undo a people import
  (#2113), P51 brief stale facts (#2115); also P34 copy the last squad (#2105), P36 brief refresh (#2081), P30 upstream
  draft (#2083), the help pages after the 7-day link (#2086), Vault 2.2.3 (#2085) and the weekly security scan (#2082).
- **In flight, not proposed:** #1932 (PR #2040), PR #2088 (app style proposal), PRs #2117–#2119 (dependencies, CI).
- **Method:** the same as rounds 1–4. Three read-only passes: (1) the brief, #24 and the decision records; (2) the
  specs, their changelogs and the six specs with phases left; (3) the first two weeks on the phone, the recent PR
  bodies, run logs, help pages, upstream drafts and lessons. Each pass grepped the modules to confirm what is really
  missing; every code claim behind a proposal was re-checked by hand (cited below). The `om-gap-analysis` batch engine
  was not used, for the reason given in round 1: it grades requirements against a `platform` profile, and this
  repository has none. No claim without a file, a spec id or an issue.
- **Size:** **S** = one PR. **M** = two or three PRs. **L** = a spec plus three or more phase PRs.
- **Company:** Vereino sp. z o.o. exists since 2026-12-22. Nothing below waits for it; P55 removes the last pages that
  still say so.
- **Privacy:** the only club named is the fictional example club **KS Victoria**. A real club is "the first club".
  No prices and no legal conclusions.

## Result in one paragraph

Round 4 closed most first-week mistakes. What is left is smaller and mostly words: one text shipped this week sends
coaches to the wrong person, a wrong sheet can no longer be undone once the families are invited and nothing says so,
empty screens state a fact without saying who fixes it, the guides lag one round behind the app, and the go-live page
still waits for a company that exists. Eight proposals need nobody but Cezar; four need an owner nod first.
**Work Cezar can do alone (rank 1–9):**
- the restore and reopen text names the club administrator only, and disappears once a restore is no longer possible;
- spec close-outs round 5 (changelog rows for five PRs, four stale "nothing is built" banners, the calendar feed spec);
- the go-live page after the company: G-0 done, and one row that maps each lawyer gate to its production switch;
- the committed import warns that inviting the families closes the undo;
- empty screens on the phone say who fixes them;
- the help guides catch up with #2105–#2114 and gain the coach's cash and the guardian's consents;
- a guide for members who train themselves;
- the invitation reminder setting says that production sends no reminder yet (docs part);
- a "before" step in the runbook that records the baseline before the families are invited.

**Work that waits on the owner first (rank 10–12):** the brief's second stale-facts pass, a notice to payers before a
charge is overdue, and the read-only reminder flag on the settings route.

## Ranked proposals

Columns: **Ask First** = migrations, new routes or contracts, dependencies, security or money rules. **Lawyer** = an
item for the lawyer table. **Club** = needs a real club before it can be built or finished.

| Rank | Proposal | Kind | Size | Ask First | Lawyer | Club |
|---|---|---|---|---|---|---|
| 1 | P53 The restore and reopen text names the wrong role (fix to #2107) | UI text, bug | S | none | no | no |
| 2 | P54 Spec close-outs, round 5 | docs | S | none | no | no |
| 3 | P55 The go-live page after the company: G-0 done and a "production switches" row | docs | S | none | no | no |
| 4 | P56 The committed import warns that inviting the families closes the undo | UI text | S | none | no | no |
| 5 | P57 Empty screens on the phone say who fixes them | UI text | S | none | no | no |
| 6 | P58 Help guides catch up: #2105–#2114, coach's cash, guardian's consents, sign-up | docs | S | none | no | no |
| 7 | P59 A guide for members who train themselves | docs, pure helper | S | none | no | no |
| 8 | P60 The invitation reminder setting tells the truth while production sends none | docs; UI | S | (b) only: additive field | moot after Q-FI06 | no |
| 9 | P61 The runbook records the baseline before the families are invited | docs | S | none | no | to run it, yes |
| 10 | P62 Brief: second stale-facts pass | docs | S | none (protected contract: owner nod) | no | no |
| 11 | P63 Payers hear about a charge before it is overdue | UI text; feature | S + M | money messaging; new notification type | no | no |
| 12 | P64 Upstream draft: CrudForm leaves an empty gap for a custom field | docs | S | none | no | no |

### P53 — The restore and reopen text names the wrong role (rank 1)

- **Gap:** #2107 (P41) shipped "Cancelled by mistake? The coordinator or the club administrator can restore it" and
  "Closed by mistake? The coordinator or the club administrator can reopen it"
  (`activities/i18n/en.json:275-276`, and `pl.json`), shown at `ClubSessionPage.tsx:502-503` and
  `ClubAttendancePage.tsx:570-571`, `:589-590`. Only the club administrator may do either:
  `RESTORE_KINDS = ['club_admin']` (`activities/commands/occurrences.ts:402`) and `REOPEN_KINDS = ['club_admin']`
  (`:495`); the restore route documents "only the club administrator restores" (`…/[id]/restore/route.ts:62`). The help
  guides already say so (`docs/help/en/coach-at-training.md:77-78`), so the app and the guide now disagree. A restore
  is also refused once the session has ended (`occurrence_already_ended`, `occurrences.ts:430`), but the cancelled
  line shows without a time check.
- **Already noticed, not filed:** `.ai/runs/2026-12-30-issue-2093-help-guides-training-outlines.md`, last line; PR
  #2116's note for the owner.
- **Why now:** it is live on `main`; in week one a coach would send the coordinator looking for a button they never see.
- **Smallest slice:** reword both keys in both languages ("Ask the club administrator: only they can restore it"),
  show the cancelled line only while the session has not ended, update the tests that assert the testids
  (`club-session-cancelled-recovery`, `club-attendance-*-recovery`; grep `packages/app/.ai/qa/tests`).
- **Ask First / lawyer:** none. Letting the coordinator restore on the phone is a permission change; see question 3.

### P54 — Spec close-outs, round 5 (rank 2)

One docs PR, as P15, P24 and P39 did:

| Spec / file | Proposed change | Evidence |
|---|---|---|
| `changelog/2026-10-20-vereino-club-management/` | Rows for #2106 (second guardian's columns), #2107 (session texts) and #2108 (share per group, A01) | No rows; the run logs of #2095 and #2097 say "no spec" |
| `changelog/2026-11-26-vereino-invitation-link-and-qr/` | Row for #2107: an invalid link offers Sign in and Forgot password | REQ-IL04 (`implemented/2026-11-26-vereino-invitation-link-and-qr.md:31`) still names only "ask the club for a new one" |
| `changelog/2026-10-27-vereino-club-payments/` | Rows for #2107 (wrong cash text) and #2110 (Today, more than 3 days) | Folder ends at #2053; #2110 edited only D-042 |
| `changelog/2026-11-14-vereino-people-life-cycle-and-data-entry/` | Row for #2112 (the duplicate warning, a warning not a block) | Folder ends at #1664 |
| `2026-11-23-vereino-training-outlines-and-medical-expiry.md:6`, `2026-12-03-vereino-google-play-android-app.md:6`, `implemented/2026-11-25-vereino-section-sign-up-form.md:6`, `implemented/2026-12-02-vereino-open-tournaments-external-sign-up.md:6` | Remove "This spec is design-only: nothing is built in its PR", as P39 did for the season plan spec | Their phases are built (status lines; E24 stories in #671 closed) |
| `2026-12-19-vereino-calendar-subscription-feed.md` | Status and folder per question 4 | Epic #1771 closed 2026-12-28; every criterion but AC-CF01 (the owner's phone check TEST-CF08) is met; status still "In progress" (`:4`) |
| `2026-12-09-vereino-operator-usage-statistics.md:4` | The "Moved to Enterprise (D-063)" banner that the grant settlement spec carries | Status "Ready for implementation" while epic #1388 closed as built in the Enterprise package |
| `2026-12-19-vereino-fixture-import.md` | No change to the status line; one changelog row "phases 0–2 built, phase 3 waits for Q-FI04" if missing | AC-FI01–04, 06, 07 ticked (`:515-521`) |
| `implemented/2026-10-27-vereino-foundation-scheduling-primitives.md:40` | Note that substitutions and settlement were built later | It still says "nothing is built"; `implemented/2026-12-13-vereino-coach-substitutions-and-settlement.md` |
| `docs/ops/clubs.md:148`, `implemented/2026-11-18-vereino-club-events-with-parts.md:249`, `payments/README.md:3` | Fix links to specs that moved to `implemented/` | They point at the old active paths |
| `.ai/specs/backlog.md:5` | "Last filed: 2026-11-26": add a pointer that later epics (E27+) are filed straight from decisions and gap rounds, or list them | The backlog has no rows for E40–E60 |

- **Ask First / lawyer:** none.

### P55 — The go-live page after the company (rank 3)

- **Gap:** `docs/ops/go-live.md` is the first club's critical path. It says "as of 2026-12-19" (`:9`), keeps **G-0
  Found Vereino sp. z o.o.** unticked (`:25`) and says "Almost every issue below is parked (`blocked`) on G-0"
  (`:27`). The company exists since 2026-12-22. The page also lists the lawyer items as one gate (G-5, `:38`) but no
  row says which production switch each answer turns on: `VEREINO_INVITATION_REMINDERS` (Q-FI06,
  `people/lib/invitation-reminders.ts:19-23`, `docs/ops/deploy.md:166`), `VEREINO_CALENDAR_FEEDS`
  (`docs/ops/calendar-feeds.md:24`), `VEREINO_WEB_PUSH` (`docs/ops/web-push.md:31`), `VEREINO_DUTIES`
  (`docs/ops/deploy.md:165`), and the gates noted only in spec status lines (declarations, lifts, account links, coach
  statistics, the exercise starter base, the fixture paste).
- **Why now:** after G-0 the owner unblocks issues from this page; an operator who reads it today sees a blocked path.
- **Smallest slice:** tick G-0 with the date 2026-12-22 and keep the agreements it names under the gates that need
  them; refresh the date line; add **G-18 Production switches**: one table, gate → setting → who turns it on.
- **Ask First / lawyer:** none (no legal conclusion: the row only maps an open item to its switch). Removing `blocked`
  from issues stays the owner's (housekeeping below).

### P56 — The committed import warns that inviting the families closes the undo (rank 4)

- **Gap:** undo of a committed import (#2113) is refused for any person with an account
  (`people/services/import-undo.ts:160`, rule `people/lib/import-undo.ts:136`). An invited guardian holds an invited
  account (`people/services/invitation-status.ts:63` counts the persons with a `userId`), so the first bulk invitation
  makes a wrong sheet impossible to undo. The runbook puts **Invite families** right after the commit
  (`docs/ops/clubs.md:155`) and still says each created item "can be undone on its own record" (`:143`). The committed
  record says only "Committed by {name} on {at}." (`people/i18n/en.json:493`); the refusal "The person has an account."
  gives no next step.
- **Why now:** a wrong or double sheet is the likeliest first-week mistake (round 4, question 8), and the order of the
  runbook walks straight into it.
- **Smallest slice:** one line on the committed import ("Check the people before you invite the families: after the
  invitations the import can no longer be undone"), a next step in the `account` reason (also an invitation not
  accepted yet; remove that person by hand), and the same sentence in runbook step 5 and the administrator guide.
- **Ask First / lawyer:** none. Allowing undo with not-yet-activated invitations is a rule change; not in this slice.

### P57 — Empty screens on the phone say who fixes them (rank 5)

- **Gap:** these texts state a fact with no step, while the pattern exists ("…The section coordinator adds coaches to
  groups — ask them", `activities/i18n/en.json:211`):
  - a coach with no group yet: "You have no groups yet." (`groups/i18n/en.json:502`) — common in week one, since the
    runbook creates the coach account before the roster;
  - "The group has no members on the session date." (`activities/i18n/en.json:97`);
  - the guardian's Today: "Nothing is planned for the next two weeks yet." (`activities/i18n/en.json:320`) and "Not in
    any group yet" (`groups/i18n/en.json:286`) — neither says the club office adds the child to a group;
  - "No guardian of this session's children shares their contact details." (`activities/i18n/en.json:157-158`) — it
    does not say parents switch it on under **Profile**;
  - "You have no groups with payments to show." (`payments/i18n/en.json:1092`).
- **Why now:** these are the screens a new club sees before its data is complete; each unanswered one is a call.
- **Smallest slice:** add "who fixes it" to each text in both languages; no logic change. Grep the tests for the keys.
- **Ask First / lawyer:** none.

### P58 — Help guides catch up with the last round (rank 6)

- **Gap (grep over `docs/help/en`):**
  - undo import (#2113) and the duplicate warning (#2112) are not in the administrator guide (only "undo a deletion",
    `administrator-first-evening.md:99`);
  - "Remind who has not answered" (#2114) and "Copy the last call-up" (#2105) are not in the coach guide;
  - the treasurer guide does not mention "waiting more than 3 days" on Today (#2110);
  - the guardian guide still says "Ask the coach or the club office for a new link" on an invalid link
    (`guardian-first-sign-in.md:17-18`), although the page now offers **Sign in** and **Forgot password?** (#2107);
  - the coach guide's only cash line is "ask the treasurer to reverse" (`coach-at-training.md:81`), while coaches take
    cash and hand it over (`payments/i18n/en.json:1275-1279`) and get the 3-day reminder (#2077);
  - the guardian guide never mentions consents or club documents (no "consent" in `guardian-first-sign-in.md`), such
    as the contact-sharing switch (`people/i18n/en.json:144`);
  - sign-up applications (`/club/applications`) are in no guide (open note in
    `.ai/runs/2026-12-28-issue-2051-help-link-member-profile.md`).
- **Smallest slice:** one docs PR in both languages, naming existing buttons only. After P53 and P56, so the guides
  quote the final texts.
- **Ask First / lawyer:** none.

### P59 — A guide for members who train themselves (rank 7)

- **Gap:** the profile's Help link gives a reader with none of the five roles the index
  (`packages/core/src/club-help.ts:38-41` returns null), and the index opens "Short guides for the people who run a
  club" (`docs/help/en/README.md:3`). Adult members and teenagers who declare for themselves have no guide; the
  guardian guide speaks to parents only.
- **Smallest slice:** a short "If you train yourself" section (sessions, declarations, "awaiting guardian
  confirmation", absences) and a fallback in `clubHelpGuideHref` for a participant, with its unit test.
- **Ask First / lawyer:** none.

### P60 — The invitation reminder setting tells the truth (rank 8)

- **Gap:** the club setting says "…before one reminder e-mail goes to a family that has not set a password yet… The
  default is 5." (`club_core/i18n/en.json:155`), and the guardian guide promises "the reminder"
  (`guardian-first-sign-in.md:11`). On production the job only counts until `VEREINO_INVITATION_REMINDERS=on`
  (`people/lib/invitation-reminders.ts:19-23`), which waits for the lawyer's Q-FI06.
- **Smallest slice:** (a) docs, Cezar alone: runbook 5a tells the operator to tell the administrator that reminders are
  off, and the guide line becomes conditional; (b) a read-only flag on `GET /api/club_core/settings` so the form says
  "Reminders are not sent on this server yet".
- **Ask First:** (b) adds a field to an existing response (read `BACKWARD_COMPATIBILITY.md`); question 6.
  **Lawyer:** moot once Q-FI06 is answered.

### P61 — The runbook records the baseline before the families are invited (rank 9)

- **Gap:** the primary metric's baseline is the treasurer's family count and overdue amounts at the end of the last
  month, plus Messenger declarations counted in one group for 4 weeks
  (`implemented/2026-10-20-vereino-club-management.md:33`; `product-brief.md`, Collection plan, "Owner and by when:
  unknown"). `docs/ops/clubs.md` has no such step (no "baseline"); its A01 section counts only after the invitations.
- **Why now:** once the families are invited the "before" numbers are gone.
- **Smallest slice:** a "Before you invite" step in runbook §5 with the counts to ask for, using
  `.ai/specs/research/templates/data-request.md`. Cezar writes it; the operator runs it with the first club.
- **Ask First / lawyer:** none. **Club:** to run it.

### P62 — Brief: second stale-facts pass (rank 10)

- **Gap:** after #2115 the brief still says grant settlement "becomes a Vereino module" (`product-brief.md:58`, `:201`)
  and lists the usage statistics (D60, `:203`) and the CRM (D62, `:204`) as core scope, while their specs say "Moved to
  Enterprise (D-063)"; "No step yet tests whether invited guardians then declare" (`:66`), both halves are built (#2050,
  #2097); `:214` lists the calendar feed and the fixture import only as "taken back", while the feed's phases are built
  and the fixture import's phases 0–2. The 2026-11-27 presentation note (`:68`) was kept on purpose in #2103.
- **Smallest slice:** a follow-up to #2115 for these lines; Enterprise items named only.
- **Ask First:** none, but the brief is a protected contract: the owner nods first.

### P63 — Payers hear about a charge before it is overdue (rank 11)

- **Gap:** the only payments notice to a payer is `payments.charge_overdue` (`payments/notifications.ts:12`); the
  other types are cash handovers and course leave (`:27-89`). The brief's evidence is the standing order that kept
  paying at last year's rate or in summer (`product-brief.md:102`) and that a visible "unpaid" status prompts payment
  (`:107`). "Standing order" appears in no guide or catalogue.
- **Smallest slice:** (S) one standing-order sentence next to the transfer hint (`payments/i18n/en.json:497`) and a
  treasurer-guide step "first month: tell the families their payer code"; (M) a notice "this month's charges are
  issued" or "your fee changes from …" (event `payments.fee.updated` exists, `payments/events.ts:21`).
- **Ask First:** money messaging and a new notification type (M); no migration. Question 7.

### P64 — Upstream draft: CrudForm leaves an empty gap for a custom field (rank 12)

- **Gap:** the person form keeps an empty gap under the birth date while no duplicate warning shows; the platform
  `CrudForm` renders a wrapper for the custom field and no option removes it
  (`.ai/runs/2026-12-29-issue-2098-possible-duplicate-warning.md`, "Open problems"). No draft in `.ai/upstream/`.
- **Smallest slice:** check upstream `main` and its issues, then one draft from `_template.md` (status `draft`).
- **Ask First / lawyer:** none; the owner approves filing. Cosmetic, hence last.

## Not proposed

### Enterprise (private repository, D-063)

Named only: D-057, D-058, D-062, D-064, D-067, D-070, the D-060/D-061 weekly-use measure, D-068 board reports, grant
settlement; filed as E41–E47, E50, E59 and #1958.

### Parked or decided (no new evidence)

- **P21–P23, P37, P38:** parked until the first club's first month. **P50:** until a club asks. **P52:** until the
  first club's first send. Nothing new.
- **A coach restores their own session or reverses their own cash:** round 4 kept it for later (question 4); question 3
  below only asks about the coordinator.
- **Batching the import undo for large sheets** (`.ai/runs/2026-12-29-issue-2102-undo-committed-people-import.md`): no
  evidence at real club sizes; the import is capped.
- **Persisted "activated via" channel, social sign-in share, the rest of call-up phase 3, standing lifts across a
  series (D-046, lawyer item on #918):** as in round 4.
- **Parked on #24:** online payment for renters, receipts and invoices (KSeF), a club's own domain, an iPhone app.

### Checked and fine

D-041 fees after acceptance (Q-J06) and answer time (`enrolment/api/overdue`), D-042 (closed by #2110), D-065 printout
wording, R15 setting, map pins, the invitation e-mail preview, bank matching by surname, the synthetic walkthrough
follow-ups 1–7 (#1880), the duplicate warning's `role="alert"`, the attendance page's live region, the error codes'
messages on the `/club` forms checked, and the operator-only steps of `docs/ops/clubs.md` (an expired administrator
invitation, shell activation counts, the Stripe fallback): none is a new gap.

### Owner and external items (no builder story)

- Lawyer: Q-FI06, L-CF1…L-CF3, L-FI01, L-EX3 (`docs/compliance/legal-verification.md`).
- Owner device or data checks: TEST-CF08 (calendar feed on iOS, Android and Outlook; untracked since #1771 closed),
  the call-up push on a device, the season plan migrations on a copy of the sandbox data.
- A real club: Q-FI04 paste sample, V-O1, V-O2, SZSP (#1016), the A01 threshold (question 8).
- Engineering and infrastructure gates: #855, #856, #732, #740, #934, #1118.
- **Housekeeping for the owner (no PR):** after G-0, remove `blocked` from the issues `docs/ops/go-live.md` parks on
  G-0 where the company was the only wait; update the #1118 body (#1192 and #1194 shown unchecked); epics #787, #918, #1074–#1077
  stay open for lawyer gates only.

### Already in an open issue or PR

#2120, #1958, #1932, #1840, #1779, #1690, #1651, #1436, #1417, #1356, #1354, #1118, #1077, #1076, #1075, #1074, #1044,
#1038, #1037, #1016, #956, #955, #934, #918, #856, #855, #853, #852, #849, #787, #747, #743, #740, #734, #671, #649,
#648, #646, #626, #565, #560, #24; PRs #2040, #2088, #2117–#2119, #732.

## Questions for the owner

Each question has a recommended answer and a one-line reason, for the auto-decide pass and the session.

1. **Approve P53–P61 as the next Cezar set, in this order?**
   **Recommended: yes.** All are S, need no migration, lawyer or club, and P53 fixes a wrong text already on `main`.
2. **P53 first and alone, before the other texts?**
   **Recommended: yes.** It is a live error; P58 then quotes the corrected text.
3. **Should the coordinator be able to restore a cancelled session on the phone, instead of only the text changing?**
   **Recommended: no, text only now.** It changes who may call a route (Q-A20); the first club's requests will show
   whether it is needed.
4. **Calendar feed spec: move it to `implemented/` with "production waits for L-CF1/L-CF2; TEST-CF08 open", and track
   TEST-CF08 in G-18 (P55)?**
   **Recommended: yes.** Every criterion but the owner's phone check is met, and the epic is closed; the other specs
   with only lawyer gates left sit in `implemented/` the same way.
5. **D-048 revisit (invoicing) fired with the company: decide now or at the end of the first club's pilot?**
   **Recommended: at the end of the pilot.** D-048 names it as its second trigger, its invoicing row is still "not decided",
   and operator tooling is Enterprise (D-063).
6. **P60: the docs part now, and the read-only "reminders off" flag on the settings route only if Q-FI06 is still open
   when the first club invites?**
   **Recommended: yes.** The docs part costs nothing; the flag becomes dead code once the lawyer answers.
7. **P63: the standing-order sentence now, and the "charges issued" notice only if the first treasurer asks?**
   **Recommended: yes.** The sentence addresses the brief's named problem; a notice is new money messaging.
8. **Set the A01 threshold and the D-061 "one week of use" definition before the first invitations?**
   **Recommended: yes, at this session.** Both halves of the A01 test are built (#2050, #2097), and D-061 says the
   weekly count is set before the pilot starts (`D-061-pilot-usage-stop-criterion.md:39`).
9. **"Families who opted out of reminders" (open note of #2101): confirm nothing is needed today?**
   **Recommended: yes.** No e-mail opt-out exists, so the coach's reminder reaches only families who have not
   answered.
10. **P62: follow #2115 with the Enterprise and A01 lines of the brief?**
    **Recommended: yes.** Agents read the brief first, and "becomes a Vereino module" for Enterprise items misleads them.
