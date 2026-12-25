# Gap analysis, round 3: ranked next proposals (P24+) for the 2026-12-26 decision session

- **Date:** 2026-12-25, for the decision session of 2026-12-26 09:00 Europe/Warsaw. **Base:** `main` at `7eee7848f`.
- **Trigger:** issue #1961 (owner, 2026-12-25). Every proposal of round 2
  (`.ai/analysis/2026-12-22-gap-analysis-round-2.md`, PR #1861) that the owner picked on 2026-12-22 is built (see
  below). **Nothing is filed and nothing is labelled.** The owner picks from this list, then the issues are filed.
- **Sources:**
  - `.ai/specs/product-brief.md`: Scope, *Later*, *Not doing*, open questions, riskiest assumptions, hypotheses, the
    stop criterion.
  - Every active spec in `.ai/specs/` and the specs that moved to `implemented/` this week, with their changelog
    folders: open acceptance criteria, unbuilt phases and follow-ups.
  - The decision records `.ai/specs/research/decisions/D-*.md` (71 today), especially those without a spec and the
    "later" or "not decided here" points inside them, and `.ai/specs/backlog.md`.
  - The parked list on #24, body and comments.
  - The synthetic onboarding walkthrough of #1880
    (`.ai/analysis/synthetic-walkthroughs/2026-12-22-onboarding-e53-e54-session-001/report.md`, PR #1887).
  - The phone UX review round 3 (PR #1912) and the bodies of the 66 PRs merged since 2026-12-21, for "follow-up",
    "out of scope" and "not in this PR" notes.
  - The drafts in `.ai/upstream/` and the lessons added since 2026-12-21.
  - The 66 open issues and 7 open PRs on 2026-12-25.
- **What landed since round 2** and is not proposed again:
  - P10 club re-send with a 7-day link (#1884) and its follow-up for a changed login e-mail (#1906);
  - P11 absence-note log (#1883), P12 panels unlock after the refresh (#1869), P13 "My units" links (#1882);
  - P14 fixture import undo, phase 2 (#1931);
  - P15 spec close-outs round 2 (#1881);
  - P16 upstream draft for the `sendEmail` message id (#1885), P17 help pages (#1890);
  - P18 match call-up: decision D-071 and spec (#1886), phase 1 (#1933) and phase 2 (#1943);
  - P20 synthetic walkthrough (#1887), and from its findings the invitation preview (#1899), the empty states on the
    phone (#1900), the next session on the guardian's first screen (#1901), the held-back count (#1902, #1935) and the
    "Families invited" step (#1938);
  - Q9 contract notes (#1889);
  - E53 phases 1–3 (#1856, #1865, #1866) and E54 phases 1–3 (#1854, #1864, #1898);
  - E56 phase 2 (#1855), E58 phase 1 (#1862);
  - the generic seams for Enterprise modules (#1863, #1905, #1913, #1917, #1925) and the FSL relicence (#1888).
- **Method:** the same as rounds 1 and 2. Three read-only passes, one each over:
  - the brief, #24 and the decision records;
  - the active specs and their changelogs;
  - the walkthrough, the phone review, the recent PR bodies, the upstream drafts and the new lessons.

  Each pass grepped the modules to confirm what is really missing. Every code claim behind a proposal was re-checked by
  hand (cited below). The `om-gap-analysis` batch engine was not used, for the reason given in round 1: it grades
  requirements against the platform through a `platform` profile, and this repository has none. The evidence rule is
  the same: no claim without a file, a spec id or an issue.
- **Size:** **S** = one PR. **M** = two or three PRs. **L** = a spec plus three or more phase PRs.
- **Synthetic evidence:** several proposals rest on the walkthrough of #1880. Its findings are `[SYNTHETIC]`
  hypotheses, never evidence (`product-brief.md`, *Hypotheses to test*). Such proposals are marked, and each is cheap
  and reversible.
- **Privacy:** the only club named is the fictional example club **KS Victoria**. A real club is "the pilot club" or "a
  club in talks".

## Result in one paragraph

The product is built, and this week closed the onboarding path end to end. The remaining gaps are smaller again, and
most of them sit on the first evening of a club and the first week of its families.
**Work Cezar can do alone:**
- one more round of spec close-outs: three specs whose last phases merged this week still show every criterion open;
- two small fixes on the bulk invitation from the walkthrough: a next step for the families who cannot be invited, and
  a counter text that coaches will not read as attendance;
- a counts-only report of how families activated (first e-mail, reminder, coach's link), which is the brief's only
  planned test of its riskiest assumption A01 and needs no migration;
- the operator runbook and the help pages, which lag E53 and E54;
- two upstream or investigation items left in PR notes and run logs.

**Work that waits on the owner first:**
- the first invitation e-mail still carries a 48-hour link, while the re-send and the reminder carry 7 days; changing
  it lifts an E53 non-goal and lengthens a token's life;
- a group-chat text that announces the app, the first slice of match call-up phase 3, a reminder for old cash
  handovers, a coach path for "I never got the e-mail", the brief refresh and coach licences.

Rank 1–8 can start the same day. Rank 9 and later need an owner answer first.

## Ranked proposals

Columns: **Ask First** = migrations, new routes or contracts, dependencies. **Lawyer** = an item for the lawyer table.
**Club / company** = needs a real club or the company (B-007, not founded) before it can be built or finished.

| Rank | Proposal | Kind | Size | Ask First | Lawyer | Club / company |
|---|---|---|---|---|---|---|
| 1 | P24 Spec close-outs, round 3 | docs | S (one PR) | none | no | no |
| 2 | P25 Bulk invitation: a next step for "Shared e-mail", "No e-mail" and "already a login" | UI | S | none | no | no |
| 3 | P26 The joined counter says "with an account", not "joined" `[SYNTHETIC]` | UI text | S | none | no | no |
| 4 | P27 How families activated: a counts-only report by channel (A01) | feature | S | an additive operator CLI; no migration | no | no; real numbers need a club |
| 5 | P28 The onboarding runbook catches up with E53 and E54 | docs | S | none | no | no |
| 6 | P29 Help reachable from `/club`, plus treasurer and coordinator guides | docs, UI | S–M | none | no | no |
| 7 | P30 Upstream draft: setting the password gives no session | docs | S | none (filing needs the owner) | no | no |
| 8 | P31 Role withdrawal made in a CLI process: confirm the cache behaviour | quality | S | none | no | no |
| 9 | P32 The first invitation e-mail carries the 7-day personal link | feature | S | lifts an E53 non-goal; a longer token life | no | no |
| 10 | P33 A group-chat text that announces the app `[SYNTHETIC]` | UI | S | none | no | no |
| 11 | P34 Match call-up phase 3, first slice: "copy the last squad" and the squad in the share text | feature | S–M | spec revision | no | no; a real club improves the choice |
| 12 | P35 Reminder for an old pending cash handover (D-042) | feature | S | a new club job key | no | no |
| 13 | P36 Brief refresh: counts, decision summary and "Next" | docs | S | none (protected contract: owner nod) | no | no |
| 14 | P37 A coach passes a corrected e-mail address to the club office `[SYNTHETIC]` | feature | M | migration, new route, who may write person data | yes (light) | no |
| 15 | P38 Coach and player licences for grant statements | feature, decision first | M | migration | no | no; core or Enterprise first |

### P24 — Spec close-outs, round 3 (rank 1)

One docs PR. It ticks what has evidence, sets the right status line and moves what is done to `implemented/`, as P15
did:

| Spec | Proposed change | Evidence |
|---|---|---|
| `2026-10-20-vereino-club-management.md` | Implemented; move | The status line (`:4`) still names "phase 2 fixture import … open until #593". AC-039 is ticked (`:957`), #593 closed on 2026-12-19, and fixture undo merged (#1931). The only unticked boxes are the two generic criteria (`:962`, `:963`), each marked only "open until #593". The fixture UI has axe, 375 px and dark-mode checks in `activities/TEST-FI04-fixture-import-phone-ui.spec.ts`. |
| `2026-12-19-vereino-family-invitations-after-import.md` (E53) | Implemented; move | Phases 1–3 merged (#1856, #1865, #1866), follow-ups #1919, #1921, #1922, #1935 and #1938 too. AC-FI01…FI07 and both generic criteria are unticked (`:430-438`), and the status still reads "Ready for implementation". The tests are `people/TEST-FI01` … `TEST-FI08`, one per criterion by the spec's own map (`:401-406`). Lawyer item Q-FI06 gates only switching on the reminders in production; it goes into the close-out note, not the criteria. |
| `implemented/2026-12-22-vereino-match-call-up.md` | Tick the criteria; fix the status line | It is already in `implemented/`, but AC-SQ01…SQ06 and both generic criteria are unticked (`:345-352`), and the line still says "phase 1 is built after E53 and E54". The tests are `activities/TEST-SQ01`, `SQ02`, `SQ04`, `SQ05`, `SQ06` and `lifts/TEST-SQ03`. The phase 2 exit gate "a push received on a test device in both languages" (`:309`) is the owner's device check: note it, do not tick it. |
| `2026-12-19-vereino-fixture-import.md` | Tick AC-FI01…04, AC-FI06 and the refusal criterion; stays `In progress` | Phase 1 merged (#1862) with `activities/TEST-FI01`…`FI04` and `TEST-FI06`. Only AC-FI07 is ticked (`:521`). AC-FI05 (paste, phase 3) and the integration criterion stay open on Q-FI04 and L-FI01. |

- **Links:** moving the club spec touches 45 files outside `.ai/runs` that link to it (`git grep -l`). The rule is to
  fix every link to a moved spec in the same commit; run logs are history and keep their links (question 2).
- **Ask First / lawyer:** none.

### P25 — Bulk invitation: a next step for the families who cannot be invited (rank 2)

- **Gap:** on the bulk invitation page, only the "No birth date" tab has a Reason column
  (`people/components/BulkInvitationsPage.tsx:128-139`). The "Shared e-mail" and "No e-mail" tabs list names with no
  reason and no action. The failure `email_taken` says only "this e-mail is already a login in the club"
  (`people/i18n/en.json:1241`). #1900, #1902 and #1935 fixed the coordinator's empty states on the phone, not these
  tabs. Walkthrough findings M4 and M9 (`report.md:127`, `:177`) predict that the administrator stops there.
- **Why now:** these are the families an administrator must fix by hand in launch week, and the page is where they look.
- **Smallest slice:** one hint per tab and per failure, with a link to the person page where the fix is made (for
  example "give the second parent their own address"). Catalogue keys and the table only. Grep
  `packages/app/.ai/qa/tests` for the tabs' testids first.
- **Ask First:** none.

### P26 — The joined counter says "with an account" (rank 3) `[SYNTHETIC]`

- **Gap:** the counter reads "{joined} of {families} joined" (`people/i18n/en.json:1289`) and
  "· {joined} of {families} joined" on the group page (`groups/i18n/en.json:590`). Walkthrough finding B2
  (`report.md:56`, tied first) predicts that coaches read it at training as who is coming.
- **Why now:** the counter goes live with the first bulk send. A cheap wording change avoids a misreading that a real
  club would otherwise have to report.
- **Smallest slice:** catalogue text only, in both languages, e.g. "{joined} of {families} families have an account".
  TEST-FI06 reads both texts through `uiText`, so no test literal changes.
- **Ask First:** none. The finding is a hypothesis; the real check stays the one in the report (`:274`).

### P27 — How families activated: a counts-only report by channel (rank 4)

- **Gap:** the brief's only planned test of A01 is to "record how many activated an account" at the first club
  (`product-brief.md:372`). The walkthrough sharpens it to "split activation by channel (invitation, reminder, coach's
  link or QR)" (`:398`; `report.md`, K1 and follow-up 9). Nothing reports it: the "Accounts" indicator counts active
  accounts only (`activities/lib/pilot-indicators.ts:5-6`), and `people/cli.ts` has only the reminder command.
- **The data is already there:** `people_invitation_links` keeps `created_by_user_id` (null for a link the reminder job
  made, a staff id for a coach's link or a re-send), `used_count` and `last_used_at` (`people/data/entities.ts`,
  `InvitationLink`). An activated account with no used link activated from the first e-mail.
- **Why now:** E53 sends to every family in January. The split can be computed afterwards from these rows, but only if
  the report exists before the operator needs it at the first club.
- **Smallest slice:** `yarn mercato people invitations status --tenant --org`, shell only, counts only: activated from
  the first e-mail, from a reminder link, from a staff link; still invited; expired. Unit tests on the pure split.
- **Limits:** an account that used both the first e-mail and a later link counts once, by the link. A persisted
  "activated via" column would remove that doubt, but it is a migration; propose it only if the counts are not enough.
- **Ask First:** an additive operator CLI (a contract surface, read `BACKWARD_COMPATIBILITY.md`). No migration, no
  route.

### P28 — The onboarding runbook catches up with E53 and E54 (rank 5)

- **Gap:** the operator's runbook `docs/ops/clubs.md` §5 has no "Families invited" step and never names the bulk
  invitation page `/backend/people/invitations`; only the help page `docs/help/en/administrator-first-evening.md` does.
  It also has no step that asks the board to announce the move to the app before the send (walkthrough K3,
  `report.md:223`, follow-up 7).
- **Why now:** the operator walks a new club through this runbook. It describes the onboarding of 2026-12-20.
- **Smallest slice:** add the bulk send, the counter, the reminder and the board announcement to §5, with links to the
  help pages.
- **Ask First:** none.

### P29 — Help reachable from `/club`, plus treasurer and coordinator guides (rank 6)

- **Gap:** the help pages of P17 are linked only from the administrator's "Start of the club" widget:
  `clubHelpHref` (`club_core/lib/start-checklist.ts:102`) is used only in
  `club_core/widgets/dashboard/start-checklist/widget.client.tsx:150`. A coach or a guardian on `/club` has no link to
  their own guide. `docs/help/` has guides for the administrator, the coach and the guardian, none for the treasurer
  or the coordinator.
- **Why now:** the coach and guardian guides exist so that the operator need not be on call; today they are reachable
  only through the administrator.
- **Smallest slice:** a "Help" link on the member profile that opens the guide for the reader's role and language,
  plus two short guides (treasurer first month, coordinator launch week) in English and Polish.
- **Ask First:** none. A menu or profile change follows the `AGENTS.md` rule to grep older tests for testids and hrefs.

### P30 — Upstream draft: setting the password gives no session (rank 7)

- **Gap:** a guardian who sets the password from the invitation must then sign in again. PR #1918: "the platform's
  reset gives no session, and changing that would be an auth change outside this issue". #1947 (open) brands the page
  and keeps the token handling. No draft exists in `.ai/upstream/`, which the `AGENTS.md` rule on Open Mercato findings
  requires for a platform gap.
- **Why now:** it is one more step in the first sign-in of every family in January.
- **Smallest slice:** check upstream `main`, search for duplicates, and write
  `.ai/upstream/2026-12-26-reset-password-without-session.md` (status `draft`). The owner approves filing it. A local
  change stays out: it is an auth change.
- **Ask First:** none for the draft.

### P31 — Role withdrawal made in a CLI process: confirm the cache behaviour (rank 8)

- **Gap:** the run log of #1852 (`.ai/runs/2026-12-21-issue-1852-coach-calendar-feed.md:50-56`, `:76-80`) records that
  a role ended by `people sync-role-expiry` in a CLI process did not clear the running app's cached access list, so the
  feature stayed until the platform cache expired (5 minutes). The log says "not confirmed and not reported upstream …
  worth a look before relying on the nightly role sync for an immediate feature loss".
- **Why now:** the nightly role sync ends seasonal coach roles. It should be clear whether the delay is the platform's
  designed cache lifetime or an invalidation that misses another process.
- **Smallest slice:** reproduce outside the integration runner. If it is the designed lifetime, record a lesson. If the
  CLI's invalidation misses the app, write an upstream draft. If anything beyond a bounded delay shows up, tell the
  owner privately and write nothing public.
- **Ask First:** none.

### P32 — The first invitation e-mail carries the 7-day personal link (rank 9)

- **Gap:** the first club invitation still says "The link is valid for 48 hours" (`foundation/i18n/en.json`,
  `foundation.account.memberInvitation.body`; `foundation/lib/invitation-copy.ts:30`; `foundation/services/accounts.ts:103`).
  Since #1884, #1906 and #1866, the re-send, a changed login e-mail and the reminder all carry the 7-day personal link
  (DD-FI10). The reminder comes on day 5, so the first link is dead from hour 48 until then. The E53 spec keeps "its
  48-hour platform link" as a non-goal (`2026-12-19-vereino-family-invitations-after-import.md:69`). Walkthrough
  finding B1, tied first, predicts that guardians let it expire.
- **Why now:** it is the e-mail every family gets in January.
- **Smallest slice:** the first invitation sends the club e-mail with a fresh 7-day personal link, reusing the path of
  #1906. Copy in both languages; one integration test on the link's lifetime.
- **Ask First:** the owner lifts the E53 non-goal, and a longer token life is a security choice (question 4). No
  migration, no route.

### P33 — A group-chat text that announces the app (rank 10) `[SYNTHETIC]`

- **Gap:** staff can copy a text for the group chat for messages, duties, lifts and orders
  (`communication/i18n/en.json:243`, `duties/i18n/en.json:286`, `lifts/i18n/en.json:10`, `payments/i18n/en.json:712`),
  but not for the move to the app: `people` and `groups` have none. Walkthrough finding M7 (`report.md:157`) predicts
  that the call to join never reaches the chat, where the brief says families are (A07).
- **Smallest slice:** on the coordinator's bulk sheet and the coach's group page, a "copy text for the group chat"
  such as "the club now uses Vereino; check your e-mail from the club, or ask the coach for your code". It carries no
  link that lets anyone join: D-044 rejects open join links.
- **Ask First:** none. The owner settles what the text may carry (question 6).

### P34 — Match call-up phase 3, first slice (rank 11)

- **Gap:** the call-up spec's "Phase 3 — Later" lists reserves, "copy the last squad", the squad size in the chat
  share text, guest players from another group, flagging lifts of children left out and a merge window for quick
  re-sends; "each needs a spec revision and an owner decision" (`implemented/2026-12-22-vereino-match-call-up.md:311-313`).
  None is built: `activities/lib/share-text.ts` has no squad, and no "copy the last squad" exists.
  `SQUAD_ACTIVITY_TYPES` is match, sparring and tournament (`activities/lib/squads.ts:9`).
- **Why now:** phases 1 and 2 merged on 2026-12-23. The spring round is their first real use, and picking the same
  squad every week is the coach's repetitive step.
- **Smallest slice:** a spec revision with "copy the last squad of this group" (no migration) and the squad count in
  the session's share text.
- **Ask First:** the spec revision. Flagging lifts of children left out would add a subscriber and a notice type; it is
  not in this slice.

### P35 — Reminder for an old pending cash handover (rank 12)

- **Gap:** D-042 lists "Old pending handovers: a reminder after some days, and what the dashboard shows" under *Not
  decided here* (`research/decisions/D-042-coach-starts-cash-handover-treasurer-confirms.md:48`). No job in `payments/lib/club-jobs.ts` reminds the confirmers.
- **Why now:** cash collected at the first matches and trainings waits in a handover until a treasurer confirms it.
- **Smallest slice:** a daily club job that tells the confirmers about handovers pending for more than N days.
- **Ask First:** a new club job key, so `SWEEP_SCHEDULES` in `foundation/ISSUE-629-retire-club-schedules.spec.ts` goes
  up in the same PR. No migration. The owner picks N (question 8).

### P36 — Brief refresh: counts, decision summary and "Next" (rank 13)

- **Gap:** the brief says "forty-five decision records" (`product-brief.md:13`) and `D-001…D-063` (`:29`); there are
  71. Its "Next" still asks to file the D44 and D45 stories (`:67`), which are built. "Hypotheses to test" is current
  since #1880.
- **Smallest slice:** an `om-discover` refresh limited to the counts, the decision summary and "Next". New club
  conversations go in only if the owner gives them.
- **Ask First:** none, but the brief's decisions are a protected contract (`SDLC.md`), so the owner nods first.

### P37 — A coach passes a corrected e-mail address to the club office (rank 14) `[SYNTHETIC]`

- **Gap:** for a guardian with no or a wrong e-mail address, the coach can only send them to the club office
  (`people/i18n/en.json:1277`, `:1286`). Walkthrough finding B3 asks whether a coach may pass the address on inside the
  app (`report.md`, follow-up 3).
- **Smallest slice:** the coach sends an address suggestion; the administrator accepts it on the person page. The
  coach never edits the person.
- **Ask First:** migration, new route, and a change to who may write person data. **Lawyer (light):** a coach handling
  another adult's contact data.

### P38 — Coach and player licences for grant statements (rank 15)

- **Gap:** the owner's grant example on #24 (comment of 2026-12-06) marks as missing a field for coach licences and
  for player licences. Nothing in the modules records a licence or qualification.
- **Smallest slice:** a decision record first: is it core, or Enterprise next to D-057 and the grant settlement?
  If core, licence type, level and expiry on a staff person, with the expiry reminder the medical date already has.
- **Ask First:** migration. The decision on core or Enterprise is the owner's (question 10).

## Not proposed

### Enterprise (private repository, D-063)

Named only: D-057, D-058, D-062, D-063 move plan step 4 (gated on #853), D-064, D-067, D-070; the weekly-use measure of
D-060 and D-061; D-068 multi-season and board reports; projects beyond grant settlement. Already filed: E41, E42 #1354,
E43 #1356, E46 #1417, E47 #1436, E50 #1651, E59 #1840. The Enterprise-only parts of the seams of #1905, #1913, #1917 and
#1925 are inert in core.

### Parked or decided (no new evidence)

- **P21–P23** (standing lifts across a series, members exporting their own data, the member MCP channel): parked until
  the first club's first month (owner, 2026-12-22). Nothing new.
- **Cash paid out by coaches at a match (referees):** Q16 closed it as outside 1.0 (`product-brief.md:420`). No new
  evidence.
- **Bulk invitation of adult participants:** Q-FI03 chose "guardians only", and E53 keeps it a non-goal (`:65`).
- **Parked on #24:** online payment for renters, receipts and invoices, a club's own domain, an iPhone app. None became
  cheaper.

### Owner and external items (no builder story)

- **Fixture import phase 3** (paste): Q-FI04 (anonymised sample) and L-FI01.
- **Calendar feed close-out:** AC-CF01 waits on the manual staging check TEST-CF08; L-CF1…L-CF3 gate production.
- **Exercise library:** Q-EX15 content reviews and L-EX3. **Training outlines** V-O1, V-O2 and **SZSP** (#1016): a
  certified club.
- **Google Play, own VPS, key store, engineering exit gates:** #1118, #934 and its stories, #740, #855, #856, the
  release PR #732.
- **Walkthrough findings that need a real club or the lawyer:** B4, B5 (reminder hour and wording; Q-FI06), M2, M3, K2,
  K4.
- **Housekeeping for the owner:** epic #1690 still carries `merge-train-failed` with no PR of its own (agents may not
  touch merge-train labels); epics whose stories are all closed (#565, #626, #671, #787, #918, #1074–#1077) can close
  once their owner and lawyer items are tracked elsewhere.
- **Harness:** `yarn harness:validate` reports 2/237 failures on `main` because `.ai/harness/` still names the archived
  reference-module spec (#1881). Those files are generated by `mercato agentic:init` and are not user-editable; the fix
  is a harness regeneration, not a product gap.
- **Upstream drafts waiting for the owner:** `2026-12-19-generator-duplicate-entity-table-names.md`,
  `2026-12-20-auth-invite-email-without-club-seam.md`, `2026-12-22-reset-password-page-phone-heading-and-toggle.md`,
  `2026-12-22-send-email-message-id.md`.
- **Pilot club** Q18, rollout owner Q01, facility rules Q04, the A01 threshold and the D-061 "one week of use";
  **company** B-007 and everything it signs.

### Already in an open issue or PR (not proposed again)

#1944–#1960 with their PRs #1962–#1966 (security report and its findings, the UX review round 4, the test coverage
review, the milestone contract, adoption totals, thread links, the invited person's password page, the collapsed
consents, the coordinator's counters, the ended-session cancel), #1930 and #1932 (Open Mercato 0.11.0), #1664, #1331,
#1044, #560, #849, #852, #853, #649, #648 and the open epics.

## Questions for the owner

Each question has a recommended answer and a one-line reason, for the auto-decide pass and the session.

1. **Approve P24–P31 as the next Cezar set, in this order?**
   **Recommended: yes.** All eight are S (P29 S–M), need no migration, lawyer, club or company, and P25–P28 tune the
   January invitations.
2. **P24: when the club spec moves, fix the links in the 45 files outside `.ai/runs` and leave the run logs as they
   are?**
   **Recommended: yes.** Run logs are history, and the rule's purpose is that living documents keep working links.
3. **P27: approve a shell-only, counts-only `people invitations status` command, without a migration?**
   **Recommended: yes.** It is the brief's only test of A01, and the rows it needs already exist.
4. **P32: may the first invitation e-mail carry the 7-day personal link instead of the 48-hour platform link?**
   **Recommended: yes, 7 days.** It is the lifetime already approved in DD-FI10 for the re-send and the reminder, and
   the reminder on day 5 otherwise follows three dead days.
5. **P29: put the help link on the member profile (one place for every role), not in the menu?**
   **Recommended: the profile.** It changes no menu contract, and every role reaches its profile.
6. **P33: may the group-chat text name the club and say "ask the coach for your code", with no link?**
   **Recommended: yes, no link.** It follows D-044, which rejects open join links, and still reaches the chat.
7. **P34: start match call-up phase 3 with "copy the last squad" and the squad count in the share text?**
   **Recommended: yes, these two only.** Both need no migration, and the coach repeats the squad every week.
8. **P35: remind the confirmers of a cash handover pending for more than how many days?**
   **Recommended: 3 days.** A handover usually waits until the next training, and three days catch the ones forgotten
   after a weekend.
9. **P36: refresh the brief's counts, decision summary and "Next" now, without new club accounts?**
   **Recommended: yes.** The stale counts mislead every agent that reads the brief first.
10. **P38: are coach and player licences core or Enterprise?**
    **Recommended: decide with the grant settlement module, after the first club's first month.** It is unclear who
    uses them besides grant statements, and D-057 already covers staff checks in Enterprise.
11. **P37: keep the coach's address suggestion for after the first club's first month?**
    **Recommended: yes.** It rests on a synthetic finding and changes who writes person data; P25 and the club office
    cover the first weeks.
