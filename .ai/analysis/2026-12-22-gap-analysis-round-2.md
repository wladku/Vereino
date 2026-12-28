# Gap analysis, round 2: ranked next proposals (P10+) for the 2026-12-22 decision session

- **Date:** 2026-12-21, for the decision session of 2026-12-22 09:00 Europe/Warsaw. **Base:** `main` at `031a8f1c0`.
- **Trigger:** issue #1859 (owner decision of 2026-12-21). Every proposal of round 1
  (`.ai/analysis/2026-12-19-gap-analysis.md`, PR #1752) is built or in flight. Cezar's ready queue is empty again.
  **Nothing is filed and nothing is labelled.** The owner picks from this list, then the issues are filed.
- **Sources:**
  - `.ai/specs/product-brief.md`: Scope, *Later*, *Not doing*, open questions, riskiest assumptions, hypotheses.
  - Every spec in `.ai/specs/` and `.ai/specs/implemented/`, with its changelog folder: open acceptance criteria,
    unbuilt phases and follow-ups recorded in close-outs.
  - The parked list on #24, body and comments, including the refresh of 2026-12-20 (#1778, PR #1794).
  - The mockup analysis `.ai/analysis/2026-12-13-mockup-brief-gap-analysis.md` and its owner questions Q1–Q10.
  - The decision records `.ai/specs/research/decisions/D-*.md`, the D-063 move plan
    (`.ai/specs/research/2026-12-13-d063-operator-tools-move-plan.md`) and `.ai/specs/backlog.md`.
  - The bodies of the PRs merged since 2026-12-19, for "follow-up" and "out of scope" notes.
  - The 61 open issues on 2026-12-21.
- **What landed since round 1** and is not proposed again:
  - E53 family invitations (spec, #1846 in progress);
  - E54 "Start of the club" (spec, #1843 in progress);
  - the lawyer table (#1783) and the go-live checklist (#1782), which were P2 and P4;
  - the spec close-outs of P5 (#1787–#1793, #1805, #1786);
  - E56 calendar feed phase 1 (#1829), with phase 2 in #1852;
  - all E57 mockup leftovers (#1806, #1807, #1809, #1811);
  - the parked-list refresh (#1794);
  - E58 fixture import spec (#1808, #1824), with phase 1 in #1853;
  - the import and payment polish of #1796–#1803.
- **Method:** the same as round 1. Three read-only passes, one each over:
  - the brief, #24 and the decision records;
  - the active specs;
  - the implemented specs, the mockup analysis and the recent PR bodies.

  Each pass grepped the modules to confirm what is really missing. Every code claim behind a proposal was re-checked by
  hand (cited below). The `om-gap-analysis` batch engine was not used, for the reason given in round 1: it grades
  requirements against the platform through a `platform` profile, and this repository has none. The evidence rule is
  the same: no claim without a file, a spec id or an issue.
- **Size:** **S** = one PR. **M** = two or three PRs. **L** = a spec plus three or more phase PRs.
- **Privacy:** the only club named is the fictional example club **KS Victoria**. A real club is "the pilot club" or "a
  club in talks".

## Result in one paragraph

The product is built and launch-shaped work is in flight, so the remaining gaps are smaller and of two kinds.
**Work Cezar can do alone:**
- four small correctness and polish fixes left as "follow-up, not in this PR" in the PRs of 2026-12-20/21: the manual
  re-send of an invitation still sends a 60-minute generic link; a staff read of an absence note logs the wrong
  session id into a person's data export; four panels unlock their buttons before the refresh; "My units" does not
  link to its sessions;
- the missing story for fixture import phase 2 (undo), without which the club spec can never close;
- a second round of spec close-outs for the process and tooling specs and for the specs whose phases merged this week.

**Work that waits on the owner first:**
- a new capability that every later feature assumes: the coach's match call-up (squad), with seams already in lifts,
  push and the calendar;
- help pages for the people who run a club, which E54 starts and does not finish;
- the bounce handling of e-mail, which first needs an upstream report;
- a few owner decisions left open by the mockup analysis.

Rank 1–7 can start the same day. Rank 8 and later need an owner answer, a new decision record or a lawyer first.

## Ranked proposals

Columns: **Ask First** = migrations, new routes or contracts, dependencies. **Lawyer** = an item for the lawyer table.
**Club / company** = needs a real club or the company (B-007, not founded) before it can be built or finished.

| Rank | Proposal | Kind | Size | Ask First | Lawyer | Club / company |
|---|---|---|---|---|---|---|
| 1 | P10 Club invitation on "Send the invitation again" | feature | S | none | no | no |
| 2 | P11 Absence-note read logs the notice id as a session id | quality | S | none for the minimal fix; a migration only if the owner picks the variant | no | no |
| 3 | P12 Panels unlock before the refresh (stale version on a quick second click) | quality | S | none | no | no |
| 4 | P13 "My units": each session links to its session page (M-24) | UI | S | none | no | no |
| 5 | P14 Fixture import phase 2 story: undo of an import (E58) | feature | S | none (spec: no migration, no route) | no | no |
| 6 | P15 Spec close-outs, round 2 | docs | S (one PR) | none | no | no |
| 7 | P16 Upstream report: `sendEmail` returns no provider message id | docs | S | none (the later build is M with a migration) | no | no |
| 8 | P17 Help pages for administrators, coaches and guardians (D-036 point 1) | docs, UI | M | possibly one public page route | no | no |
| 9 | P18 Coach call-up for a match (squad) | feature, spec first | L | migration, new routes and commands, isolation probes | yes (light) | no; a real club improves the design |
| 10 | P19 Mockup owner questions Q2, Q5, Q8, Q9 | UI | S each | Q8 and Q9: migration; Q2: additive contract change | no | no |
| 11 | P20 Synthetic walkthrough of the onboarding flow (E53 + E54) | docs, discovery | S | none | no | no |
| 12 | P21 Standing lifts across a series (D-046 "later") | feature | M | migration, command contract | yes (consent text) | no |
| 13 | P22 Members export their own data (self-service) | feature | M | new member route | yes | no |
| 14 | P23 Member agent channel (MCP, DD-40) | feature, spec first | L | new dependency, auth contract, migration, likely a token exception in `AGENTS.md` | yes | no |

### P10 — Club invitation on "Send the invitation again" (rank 1)

- **Gap:** #1818 made the first account invitation the club's own e-mail. The manual re-send is unchanged and still
  goes through the platform password reset:
  - `foundation/services/accounts.ts:403-416` (`resendInvitation`) mails "Your invitation, sent again" with no club
    name or sender, and a link that "will expire in 60 minutes";
  - `people/commands/accounts.ts:183-197` (`people.persons.resend_invitation`) calls it.

  PR #1818 names the re-send "outside this issue". The E53 spec avoids this path for its reminder for the same reason:
  "the re-send link expires after 60 minutes, which is useless in an e-mail read the next evening"
  (`.ai/specs/implemented/2026-12-19-vereino-family-invitations-after-import.md`, DD-FI10).
- **Why now:** E53 sends invitations to every family in January. Staff will press "Send the invitation again" for
  the families who lost the first e-mail, and a guardian who opens the e-mail the next evening gets a dead link.
- **Smallest slice:** the re-send sends the club's invitation e-mail, as #1818 does, with a fresh 7-day personal
  invitation link (`people/services/invitation-links.ts`, as DD-FI10 does for the reminder). The per-account limits
  and the 409 `invitation_not_pending` stay. One integration test: the re-send e-mail names the club, and its link
  opens the personal invitation page.
- **Ask First:** none. Same command id, same route, catalogue keys only. The link lifetime follows DD-FI10, which the
  owner already approved with the E53 spec (#1842).

### P11 — Absence-note read logs the notice id as a session id (rank 2)

- **Gap:** when staff read an absence note that has no session, `readAbsenceNotice` writes the notice's own id into
  `activities_contact_access_log.occurrence_id`. The line is
  `extra: { occurrenceId: occurrenceId ?? row.occurrenceId ?? row.id }` (`activities/services/absence-notices.ts:445`).
  A person's data export then lists a read "in a session" whose id exists nowhere. Since #1821 the column may be null,
  but the new check wants exactly one of session or group. PR #1821 records this as "noted, out of scope".
- **Why now:** the contact access log is what a guardian receives on an access request. A wrong reference in it is a
  correctness defect in personal data that should be fixed before real data. It is not a leak: the id belongs to the
  same person's own notice.
- **Smallest slice:** log the notice's group, or the session when there is one, and never the notice id. Add a unit
  test on the choice and extend the absence-notice integration test with the log row.
- **Ask First:** none for that slice. If the owner wants a separate "notice" key in the log, that is a migration on
  the check constraint (see question 3).

### P12 — Panels unlock before the refresh (rank 3)

- **Gap:** #1814 fixed `ImportRecord`, which re-enabled its buttons in `finally` before `await refresh()`. A quick
  second click in that gap sends the old `updatedAt` and gets a 409 conflict bar for the user's own change. The PR's
  "Follow-up (not in this PR)" names the same pattern elsewhere, and it is there on `main`:
  - `lifts/components/SessionLifts.tsx:134-136`;
  - `activities/components/club/ClubSessionPage.tsx:275-277`;
  - `people/components/GuardianshipsPanel.tsx:646-648`, `:677-679`, `:700-702`;
  - `people/components/RolesPanel.tsx:184-186`.
- **Why now:** the first two are the guardian's and the coach's phone screens, where a double tap is common.
- **Smallest slice:** refresh first, then unlock, as #1814 did, in the four components. Add one integration check on
  the session page: a double tap produces no conflict bar.
- **Ask First:** none.

### P13 — "My units": each session links to its session page (rank 4)

- **Gap:** the mockup M-24 links every listed session to its session page (`docs/ux-concept/mockups/app.ts:2610`).
  In the app, `activities/components/club/ClubUnitsPage.tsx` links only to the calendar (`:86`), and
  `activities/components/coach-units-client.tsx` renders no link. The item waited for the substitutions spec, which is
  now implemented (#1764).
- **Why now:** a coach who opens "My units" to take attendance or ask for cover needs one tap more than the mockup
  promises.
- **Smallest slice:** each row is a link to `/club/occurrences/{id}` (the existing session page). Keyboard and screen-
  reader names come from the row text. Before committing, grep `packages/app/.ai/qa/tests` for the row's testid
  (`AGENTS.md` rule on changed UI contracts).
- **Ask First:** none.

### P14 — Fixture import phase 2 story: undo of an import (rank 5)

- **Gap:** phase 2 of the fixture import spec (undo of `activities.fixtures.import`, error `fixture_undo_blocked`,
  "Undo last import", TEST-FI07) has no story issue:
  - epic #1779 lists only S01;
  - #1853 (phase 1) says "Out of scope: phase 2 (undo) and phase 3 (paste…)";
  - the spec is `.ai/specs/2026-12-19-vereino-fixture-import.md:449-459`.

  The exit gate of phase 2 is what ticks AC-039 of the club spec, which is one of its last three open boxes
  (`2026-10-20-vereino-club-management.md:957`, `:962-963`).
- **Why now:** without the story the club spec cannot close, and a club that imports the wrong spring round has no
  way back.
- **Smallest slice:** file the story now, labelled to start after #1853 merges. It is undo through the command bus as
  the spec defines it.
- **Ask First:** none. The spec's phase 2 adds no migration and no route.

### P15 — Spec close-outs, round 2 (rank 6)

One docs PR. It ticks what has evidence, sets the right status line and moves what is done to `implemented/`:

| Spec | Proposed change | Evidence |
|---|---|---|
| `2026-11-18-merge-throughput.md` | Implemented; move | all four criteria ticked (`:172-175`), and MT-AC-01 met on 2026-12-17 after #1039. Only the status line (`:4`) is stale. REQ-MT05 and part of REQ-MT06 live in the Cezar configuration, outside the repository. |
| `2026-11-24-cezar-stall-prevention.md` | Implemented once ST-AC-03 has evidence or a waiver | ST-AC-01 waived (#859), ST-AC-02 and ST-AC-04 met. The ST-AC-03 push is live per the owner's comment closing #711 on 2026-12-08; only the forced-run evidence is missing (`:118-121`). |
| `2026-11-24-phase-level-story-start.md` | Implemented; move | PS-AC-01 met (PR #792), PS-AC-02 is "observation only". The status line still says it "needs its own review". |
| `2026-08-06-reference-module-activation.md` | Archived (no product need) | Draft from the scaffold. Neither `example` nor `design_system` is in `src/modules.ts`, and the example agents are forbidden by `forbidden-packages:check` (`:141`). |
| `2026-10-21-engineering-standards-and-patterns.md` | Status line and the ENG-AC-12 note only | The line names closed #581. The grouped Renovate PRs #1830 and #1831 merged on 2026-12-21, which is the first half of ENG-AC-12. The release-tag half waits for the owner's release PR #732. |
| `2026-12-19-vereino-calendar-subscription-feed.md` | `In progress`; tick the phase 1 criteria | Phase 1 merged (#1829); AC-CF02 and AC-CF04…CF08 have tests per the changelog. The status still reads "Ready for implementation" and every AC is unticked (`:642-659`). |
| `2026-12-03-vereino-google-play-android-app.md` | Gap notes on the two generic criteria | They are unticked with no note (`:418-419`), although all phase PRs merged. The device and Play Console criteria stay with the owner (#1118). |

- **Ask First / lawyer:** none. Archiving and the ST-AC-03 waiver need an owner nod (question 5).

### P16 — Upstream report: `sendEmail` returns no provider message id (rank 7)

- **Gap:** bounce, complaint and suppression handling for e-mail (`communication_email_status`, S12.5) is deferred
  "until the upstream `sendEmail` change ships". Sources: `2026-10-20-vereino-club-management.md:828` and
  `implemented/2026-10-27-vereino-foundation-messaging-primitives.md:45`, `:85`, `:394`, `:427`. But
  `.ai/upstream/` holds no report asking for that change, which the `AGENTS.md` rule on Open Mercato findings
  requires. In the app, nothing reads a bounce: grep for `bounce|complaint` in the modules finds only unrelated text.
- **Why now:** E53 sends an e-mail to every imported guardian. A wrong address from a spreadsheet keeps failing
  silently, and the coach's "pending families" list cannot tell "not opened" from "never arrived".
- **Smallest slice:** check upstream `main`, search for duplicates, and write `.ai/upstream/2026-12-22-send-email-
  message-id.md` (status `draft`). The owner approves filing it. The build itself (a provider webhook, an address
  status, the "never arrived" mark in the pending list) is a later M with a migration and provider credentials.
- **Ask First:** none for the draft.

### P17 — Help pages for administrators, coaches and guardians (rank 8)

- **Gap:** D-036 point 1 puts "the product page and the documentation at the root" of the main domain
  (`research/decisions/D-036-domain-vereino-org-and-club-subdomains.md:12`). The root shows only the club finder and
  privacy links (`club_core/components/ClubLanding.tsx`). `docs/` holds operator, compliance, partner and store
  documents, and no help for the people who run a club. E54 shows the administrator *what* to do next, not *how*.
- **Why now:** onboarding a second and third club without the operator on call needs both the checklist and a page
  to send a new coach or treasurer to.
- **Smallest slice:** three short task-based guides (administrator first evening, coach at training, guardian first
  sign-in) in both languages. Where they live is the owner's call (question 6).
- **Ask First:** a public page route only if the owner picks "in the app". No migration.

### P18 — Coach call-up for a match (squad) (rank 9)

- **Gap:** a coach cannot choose who is called up for a match. Every feature that needs it treats the whole group as
  called up and waits for "a separate spec":
  - D-046 (`research/decisions/D-046-parent-lifts-to-sessions.md:40`, `:75`), the parent lifts spec
    (`implemented/2026-11-28-vereino-parent-lifts.md:73`, `:424`) and the push spec
    (`implemented/2026-12-02-vereino-web-push-notifications.md:48`: "no call-up concept exists yet");
  - the optional seam `lifts.calledUp` (`lifts/services/directory.ts:24`) has no registration anywhere;
  - `calledUpChildren` in `activities/services/calendar.ts:448` returns the roster;
  - the coach's "match squad" block (`activities/components/club/MatchSquad.tsx`, #682) only lists the players whose
    declaration is not "no", with their medical status. It is derived, and the coach chooses no one.

  No entity, decision record or issue exists for it. Brief assumption A09 rests on it (`product-brief.md:379`).
- **Why now:** match days are the weekly peak for a football club starting in spring. Lifts, push and the guardian's
  "who else plays" view all get better the day a squad exists, with no change to them, because the seam is already
  there.
- **Smallest slice:** a decision record, then a spec. Phase 1: the coach picks the squad for one match session on
  the phone, guardians see "called up / not called up" on the session, and the module registers `lifts.calledUp`.
- **Ask First:** a migration, new routes and commands, and isolation probes. **Lawyer (light):** other guardians see
  the called-up children's names, as the existing roster rule R15 already allows. The spec should confirm it.

### P19 — Mockup owner questions Q2, Q5, Q8, Q9 (rank 10)

Four owner questions of the 2026-12-13 mockup analysis are still open. Each is S once answered:

- **Q2:** the M-13 link-request page shows no place. The public session route returns no place by design DD-17
  (`activities/api/public/[clubSlug]/sessions/[occurrenceId]/route.ts:86`). Changing it is an additive contract
  change and a privacy trade-off.
- **Q5:** M-10 applies the language on Save; the mockup applies it on pick
  (`people/components/club/ClubProfilePage.tsx:269-274`). UI only.
- **Q8:** rules or schedule files on a club event's public page. The file kinds allowed today are `poster`,
  `funder_logo`, `photo` and `graphic` (`activities/lib/club-event-files.ts:14`). A new kind changes the database
  constraints (`activities/data/entities.ts:347`, `:356-361`), so it is a migration, and it reverses DD-T10 ("no PDF").
  PR #1807 left it open.
- **Q9:** free-text notes on management contracts. Only encrypted `terms` exist, and PR #1809 notes that notes need a
  migration. Institutions already have `notes` (`club_core/data/entities.ts:596`).

### P20 — Synthetic walkthrough of the onboarding flow (rank 11)

- **Gap:** the brief says under *Hypotheses to test*: "None. No synthetic walkthrough has been run."
  (`product-brief.md:393-395`). No `om-synthetic-users` output exists in `.ai/`.
- **Why now:** E53 and E54 define the first evening of a new club and the first sign-in of its families. A panel of
  administrator, coach and guardian personas can walk those specs before a real club does, which tests A01 and A07
  cheaply. Its findings are hypotheses only, never evidence.
- **Smallest slice:** one `om-synthetic-users` run on the two specs. Write the report to `.ai/analysis/`, with the
  brief's hypotheses line updated.
- **Ask First:** none. The owner decides whether the run is worth the time (question 8).

### P21 — Standing lifts across a series (rank 12)

- **Gap:** lift offers and requests are tied to one session (`lifts/data/entities.ts:21`, `:33`, `:110`, keyed on
  `occurrence_id`). A parent who drives every Tuesday offers the lift again each week. D-046 names "standing lifts
  across a series" as later (`:76`), and the lifts spec says it needs its own revision (`:48`, `:424`).
- **Smallest slice:** a spec revision, then "repeat this offer for the series until …" with one offer per session
  created by the command. Cancelling one session cancels only its offer.
- **Ask First:** migration and command contract. **Lawyer:** whether the lift consent text covers recurring rides.

### P22 — Members export their own data (rank 13)

- **Gap:** only an administrator can start a person's data export (`people/api/persons/[id]/data-export/route.ts`).
  The member area has no route or page for it. The spec made it a non-goal: "identity checks stay with the club"
  (`implemented/2026-11-21-vereino-person-data-export.md:64`, `:443`).
- **Smallest slice:** "Download my data" on the member profile for the signed-in adult or guardian, for themselves
  and their wards. It reuses the export service and is limited to one export a day.
- **Ask First:** a new member route. **Lawyer:** whether self-service satisfies the access and portability requests,
  and how wards' data is handled.

### P23 — Member agent channel, MCP (DD-40) (rank 14)

- **Gap:** a narrow MCP server for a member's own AI agent was decided as "after 1.0 with its own specification".
  It starts read-only (sessions, declarations, profile) with revocable per-agent tokens
  (`2026-10-20-vereino-club-management.md:96`, `:153`, `:706`). The calendar feed spec removed it from being the first
  slice (`2026-12-19-vereino-calendar-subscription-feed.md:129`). Under `modules/` there is no MCP server except
  `example/`, and there is no issue. V-15 (how a third-party client is authorised) is only "partly known".
- **Smallest slice:** a spec first. Its first decision is whether this is core or Enterprise under D-063.
- **Ask First:** new dependency (an OAuth 2.1 authorisation server), new public contract, migration, and probably a
  token exception in `AGENTS.md`. **Lawyer:** the notice that data reaches the member's chosen AI provider.

## Not proposed

### Enterprise (private repository, D-063)

- **D-063 move plan step 4:** `pilot_register` leaves public `main` in one removal PR, and the usage statistics, CRM
  and grant settlement specs are archived in public (Q-MV03). It is "still to file, in the public repository"
  (`research/2026-12-13-d063-operator-tools-move-plan.md:119`, `:143`). It is gated on step 3 running on staging
  (#853), so it is filed when #853 closes, not now.
- **A measure for the D-061 stop criterion:** "one week of use" is not computed anywhere (`product-brief.md:356`,
  `:385`). It belongs to the operator tools (usage statistics, Enterprise since #1750). The owner sets the threshold.
- **Multi-season attendance and board reports:** named as possible Enterprise work in
  `research/decisions/D-068-coach-attendance-statistics.md:30`.
- Already filed: E41, E42 #1354, E43 #1356, E46 #1417, E47 #1436, E50 #1651 with its public seams #1860, and E59
  #1840.

### Owner and external items (no builder story)

- **Fixture import phase 3** (paste of the league portal's match list): waits on the owner's anonymised sample (Q-FI04)
  and lawyer item L-FI01 for production.
- **Monthly or season training plans** (D-038 point "later", D-069): their revisit trigger is real use of the outline
  library by a club. Record the trigger; do not build now.
- **A separate place for each part of a club event** (DD-T05, Q-T02, Q-T23 of the club events spec): kept "not in
  this version" by the owner. It is better designed with a club that runs a multi-venue event.
- **Bank statement profiles** (Q-054): need real statement files from the pilot club.
- **Training outlines V-O1 and V-O2, SZSP Q-SZ01 and Q-SZ02:** need a certified club (#1016).
- **Exercise library close-out:** the starter-set content reviews (Q-EX15) and lawyer item L-EX3.
- **Google Play release criteria** GP-AC-01/03/09/10/13 and Q-GP11/Q-GP12: owner device work and the lawyer (#1118).
- **Pilot club** Q18, rollout owner Q01/Q-039, facility rules Q04. **Company** B-007 and everything it signs.
  **Hosting, key store, penetration test, super-administrator, exit gates:** #934, #740, #743, #747, #855, #856, as
  ordered in `docs/ops/go-live.md`.
- **Parked on #24** (comment of 2026-12-20): online payment for renters, receipts and invoices, projects beyond grant
  settlement, a club's own domain, an iPhone app.

### Already in an open issue (not proposed again)

E53 #1846–#1848, E54 #1843–#1845, E56 #1852, E58 #1853, #1849 (AC-CS03 test), #1857 (weekly Renovate group), #1664
(audit log anonymization), #1331 (required fields), #560 (accounting retention), #649 and #853 (Enterprise package),
#852, #849, #648, #1044 and the release PR #732.

## Questions for the owner

Each question has a recommended answer and a one-line reason, for the auto-decide pass and the session.

1. **Approve P10–P15 as the next Cezar set, in this order?**
   **Recommended: yes.** All six are S, need no Ask First, lawyer, club or company, and P10–P12 protect the E53
   launch.
2. **P10: may the manual re-send use the same 7-day personal link as the E53 reminder, instead of the 60-minute reset
   link?**
   **Recommended: yes, 7 days.** It is the lifetime already approved in DD-FI10, and a 60-minute link is dead by the
   next evening.
3. **P11: log the notice's group (no migration), or add a separate "notice" key to the access log (migration)?**
   **Recommended: the group, no migration.** The group is the scope staff read it in, and the export stays
   consistent with the #1821 check.
4. **P14: file the fixture undo story now, to start after #1853, or wait until phase 1 merges?**
   **Recommended: file now with the dependency named.** The queue stays non-empty and the club spec has its path to
   close.
5. **P15: archive the reference-module spec, and waive the forced-run evidence of ST-AC-03?**
   **Recommended: archive, and waive.** No product need exists for the reference modules, and the push is live per
   the owner's own comment on #711.
6. **P17: help pages in the app (a public route under the main domain) or as Markdown in `docs/` linked from the
   panel?**
   **Recommended: Markdown in `docs/` first, linked from E54's checklist.** No new route or contract, and the pages
   can move to the main domain with the product page later.
7. **P18: write a decision record and a spec for match call-ups now, or after the first football club's spring
   round?**
   **Recommended: decision record and spec now, build after E53/E54.** Three built features already wait on the seam,
   and the spring round starts in March.
8. **P20: run one synthetic walkthrough on E53 and E54 before the first club signs in?**
   **Recommended: yes, one run.** It is a cheap check of the first-evening flow, and its findings stay hypotheses.
9. **P16: approve filing the `sendEmail` message-id request upstream once the draft is ready?**
   **Recommended: yes.** It is the only path to bounce handling, and it is a platform gap that the rules ask to report.
10. **P19 (mockup questions): Q2 keep the place hidden; Q5 keep "apply on Save"; Q8 no files on the public event page;
    Q9 add contract notes?**
    **Recommended: as listed.** Q2 and Q8 keep decisions DD-17 and DD-T10. Q5 matches the rest of the profile form.
    Q9 matches the `notes` institutions already have, at one small migration.
11. **P21–P23: keep standing lifts, member self-export and the MCP channel parked until after the first club's first
    month?**
    **Recommended: yes.** Each needs the lawyer, and none blocks a club from starting.
