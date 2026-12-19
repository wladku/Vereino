# Gap analysis: `main` against the brief, the specs and the parked list (#24), for the next scope

- **Date:** 2026-12-19. **Base:** `main` at `db9c98ca8`.
- **Trigger:** owner decision of 2026-12-19 on E05 #24: all approved scope is built, so this docs-only run proposes the
  next epics and stories. **Nothing is filed and nothing is labelled `cezar`**; the owner approves the proposals in a
  decision session, then `om-backlog` files them.
- **Sources:** `.ai/specs/product-brief.md` (Scope, Open questions, Riskiest assumptions, Non-goals); every spec under
  `.ai/specs/` that is not in `implemented/` or `archive/` (21 of them), with its changelog folder; the parked list and
  owner comments on #24; the open issues and epics on 2026-12-19; `docs/ops/clubs.md` (onboarding runbook) and
  `docs/compliance/legal-verification.md` (lawyer list).
- **Method:** two read-only passes over the specs. Each one listed the unbuilt phases, unticked acceptance criteria,
  open questions, lawyer items and unapproved Ask First items, then grepped the modules to confirm what is really
  missing. Every gap that a proposal rests on was re-checked by hand in code (cited below). As in the 2026-12-13
  analysis, the `om-gap-analysis` batch engine was not used. That engine grades requirements against the *platform*
  (Open Mercato) using a configured `platform` profile and interactive phase stops, and this repository has neither.
  The evidence rule is the same: no claim without a file or a changelog entry.
- **Lens:** volunteer-run kids' clubs, phone-first for every role except the administrator, who works on desktop.
  The ranking prefers work that lets a club **start in January 2027 on staging** and move to production later.
  Examples use only the fictional example club **KS Victoria**.
- **Size:** rough, in pull requests. **S** = one PR. **M** = two or three PRs. **L** = a spec plus three or more phase PRs.

## Result in one paragraph

The approved product is built. Every *Now* item of the brief has merged code, and so do E36–E40, E44, E48, E49, E51,
E52 and the A05 substitutions. The remaining gaps are not in features. They are in **getting a real club live**:

- Families arrive by import, but each guardian's account is still created one person at a time.
- The administrator's first steps exist only as an operator runbook.
- The lawyer questions are spread over a dozen specs, and the batched list holds five of them.
- The production gates are spread over a dozen issues.
- Five specs whose phases are all merged still read "In progress", and some of them describe their questions as
  pending.

So the top of the list is small, launch-shaped work. Larger new capabilities come after it.

## Ranked proposals

| Rank | Proposal | Kind | Size | Ask First | Lawyer |
|---|---|---|---|---|---|
| 1 | P1 Invite every family after the import | feature | M | additive route + club job key; no migration expected | yes (light) |
| 2 | P2 Consolidated lawyer brief | docs | S | none | it *is* the lawyer item |
| 3 | P3 Administrator's first-steps checklist in the panel | feature | S–M | none expected | none |
| 4 | P4 Production go-live checklist | docs | S | none | links to P2 |
| 5 | P5 Spec close-outs and drift sync | docs | S each (5–7) | none | none |
| 6 | P6 Personal calendar subscription feed (Q-048) | feature, spec first | L | migration, sessionless token lookup, new contract | yes |
| 7 | P7 Mockup leftovers from the 2026-12-13 analysis | UI | S | none | none |
| 8 | P8 Refresh the parked list and the brief's *Later* | docs | S | none | none |
| 9 | P9 Fixture import (REQ-039), still parked | feature | M | likely migration | none |

### P1 — Invite every family after the import (rank 1)

- **Gap:** the import (`/backend/people/imports`, `people/commands/imports.ts`) creates people, guardianships and
  group memberships, but **no accounts**. Accounts come from these commands in `people/commands/accounts.ts`:
  - `people.persons.create_account`, one person at a time;
  - `people.persons.share_invitation`, a personal link that staff share by hand.

  There is no bulk action. For KS Victoria with about 120 families, launch week means 120 separate clicks or
  120 links. The coach's list of pending families exists (`GET /api/people/invitations/pending`). What is missing
  is the action that invites them all, a count of who has joined, and a reminder.
- **Stories:**
  1. The administrator or coordinator selects a group, a section or the whole club and sends the account invitation
     to every guardian who has an e-mail and no account yet. A preview shows how many will be invited and how many
     cannot be invited (no e-mail). Each invitation is the existing one; nothing new reaches the guardian.
  2. A "joined so far" counter per group (invited / joined / no e-mail), on the panel dashboard and on the coach's
     phone next to the pending list, so the coach can chase the rest at training with the QR code.
  3. One reminder e-mail to guardians who have not joined after N days (club setting, default 5). It is sent once and
     never repeated.
- **Value:** guardians on their phones are the adoption metric, and the stop criterion D61 counts weekly attendance
  and payments. A club cannot reach it while families wait for one-by-one invitations. This is the single biggest
  piece of friction between "the club is created" and "parents use it".
- **Dependencies:** none. It reuses the invitation commands, the pending list and the e-mail sending of E28.
- **Ask First:** a new bulk route and command (an additive contract) and a new club job key for the reminder, which
  raises `SWEEP_SCHEDULES` in `ISSUE-629`. No migration is expected if "invited at" is read from the existing
  invitation row. The spec confirms this; if it needs a column, that is an Ask First migration.
- **Lawyer (light):** an invitation e-mail to every imported guardian rests on the club's membership relation
  (art. 6(1)(b)). Add one line to P2, asking whether the reminder needs an opt-out.

### P2 — Consolidated lawyer brief (rank 2)

- **Gap:** the owner consults the lawyer once, at the end (owner decisions of 2026-12-02 on #787 and #918).
  `docs/compliance/legal-verification.md` § *Items for the lawyer* holds only OA-I1, OA-I2, Q-J09, Q-OE11 and Q-GA02.
  These open lawyer items are recorded only in their own specs or issues:
  - Q-O03 and Q-O06 (outline licence; legal basis for the medical date);
  - Q-GP11 and Q-GP12 (Play Data safety and Vereino's role);
  - L-CS01–L-CS03 (substitution reasons, hours, visibility);
  - Q-ST13 (the "fading" flag in the club's information text);
  - L-EX1–L-EX4 (exercise licence, terms, the starter base from published programmes, images);
  - the E32 lifts notice and legal basis;
  - the E34 lapse rule (Q-PR09) together with the processing agreement;
  - D-066 (the legal value of a confirmed declaration);
  - the E23 CLA, EULA and partner agreement;
  - the social sign-in privacy notice naming Google and Facebook;
  - the E46 CRM items Q-CR05 and Q-CR12.
- **Story:** one docs PR. It moves every open lawyer item into that table with its source and the release it blocks,
  grouped by what blocks the **first production club** (image consent, medical date, the processing agreement and
  lapse rule, the privacy notice, applicants, open events, declarations) and what blocks only a later release (Play,
  the public library, the CRM, Enterprise contracts). It adds a short Polish cover letter in the owner's private notes,
  not in the repository.
- **Value:** production for any club waits on the lawyer. One complete list turns "consult once" into one meeting
  instead of three.
- **Dependencies:** none. **Ask First:** none.

### P3 — Administrator's first-steps checklist in the panel (rank 3)

- **Gap:** the ten first steps of `docs/ops/clubs.md` §5 exist only in the operator runbook. They are: settings, structure,
  season, groups, import, fees, online payment, coaches, publishing and the first coach signing in. The panel
  dashboard has single-purpose widgets (`people/widgets/dashboard/sections-without-coordinator` and others) but no
  setup progress.
- **Story:** a dashboard widget "Start of the club" with one line per step. Each line is done or not done, derived
  from data that already exists (counts and settings), and links to its page. The widget hides itself when every step
  is done. Each module contributes its own step through an optional DI contributor, so the widget reads no other
  module's tables.
- **Value:** a volunteer administrator sets up KS Victoria in an evening without the operator on call, which is what
  makes onboarding more clubs in January possible.
- **Dependencies:** none. P1 adds its own line ("families invited") once it lands.
- **Ask First:** none expected: an internal DI contributor, no route contract, no migration. If the owner wants a
  manual "dismiss", it uses the platform's dashboard layout, not a new table.
- **Lawyer:** none.

### P4 — Production go-live checklist (rank 4)

- **Gap:** the gates before the first real club data on production are spread over these issues:
  - E33 #934/#955/#956/#1037/#1038 (VPS purchase, deploy, backups, restore drill, processing agreement with the
    host);
  - the key store cutover #740 (AC-K02/K04/K06);
  - the external penetration test #743;
  - the super-administrator check #747;
  - the exit gates #855 and #856;
  - #852 (`delete-club` of the test club on or after 2027-01-08);
  - the social sign-in production steps #849;
  - the Play release (GP-AC-01/03/09/10/13);
  - the company B-007 that signs every agreement.
- **Story:** one docs page, `docs/ops/go-live.md`, that orders these gates, names who does each one and what it waits
  for, and links to each issue. It is a checklist, not a new decision.
- **Value:** the owner sees the shortest path from staging to production in one place. Nothing is forgotten when the
  company is founded.
- **Dependencies:** none (P2 is linked for the lawyer gates). **Ask First:** none.

### P5 — Spec close-outs and drift sync (rank 5)

Every phase of these specs is merged, but their acceptance criteria are unticked and their status lines still read
"In progress". One docs PR per spec ticks the criteria with evidence, sets `Implemented` (or names the external item
that keeps it open) and moves it to `implemented/`:

| Spec | What is left besides the close-out |
|---|---|
| `2026-12-11-vereino-any-discipline.md` | nothing; the verdict still says "phases 2–3 wait for phase 1" |
| `2026-12-13-vereino-coach-substitutions-and-settlement.md` | lawyer L-CS01–L-CS03 (production texts only) |
| `2026-12-16-vereino-section-vocabulary-for-roles.md` | nothing |
| `2026-12-17-vereino-coach-attendance-statistics.md` | the Open Questions table still marks Q-ST01…Q-ST12 pending and the verdict "Blocked", although the defaults were applied on #1687; Q-ST13 stays with the lawyer |
| `2026-12-17-vereino-exercise-library-for-outlines.md` | stays In progress: the content reviews of Q-EX15 (outside reviewers) and L-EX3 |
| `2026-12-02-vereino-szsp-copy-view-and-reminders.md` | SZ-AC-10 is met by #1639 but unticked; Q-SZ01 and Q-SZ02 parts wait for a certified club |
| `2026-11-23-vereino-training-outlines-and-medical-expiry.md` | the Ask First table lists four items as "open" that exist in code; V-O1 and V-O2 wait for a certified club |

Also: `2026-12-09-vereino-operator-usage-statistics.md` and `2026-12-10-vereino-operator-crm.md` still place their glue
in the public `pilot_register`. The owner decided on 2026-12-18 (#1739) that both are Enterprise modules, so each spec
needs a short note pointing to the private repository (see *Enterprise* below).

- **Value:** indirect. The readiness picture is true, and the next decision session does not re-read stale
  "pending" rows.
- **Ask First / lawyer:** none.

### P6 — Personal calendar subscription feed (Q-048; rank 6)

- **Gap:** no calendar feed exists (no `text/calendar` or `.ics` in `packages/app/src`). Q-048 of the club spec
  ("does the calendar subscription feed move into 1.0?") is open and non-blocking. The brief's riskiest assumption A07
  ("in-app notifications and e-mail reach guardians") has one guardian who mutes messengers and checks the schedule
  the day before.
- **Epic (spec first):**
  1. a guardian, adult member or coach subscribes the phone's own calendar to their sessions in Vereino (own and
     wards' sessions, or a coach's groups), with times and cancellations;
  2. the link can be revoked and reissued from the profile;
  3. the feed holds no other children's names and no contact data.
- **Value:** the schedule sits where parents already look, on the phone's calendar, with no app to open. It
  complements push (E38) for the families who mute everything.
- **Size:** L (a spec, then two phases).
- **Ask First:**
  - a migration (feed token per person);
  - a **sessionless token lookup**, which needs an approved exception in `AGENTS.md`, as Q-IL05 did;
  - a new public route contract and its isolation probes.
- **Lawyer:** a link that anyone holding it can read exposes a child's training times and places. Ask about the
  minimum content, the default (opt-in), and whether the place is shown.

### P7 — Mockup leftovers (rank 7)

The items that the 2026-12-13 analysis listed as "small but not filed" were re-checked on `db9c98ca8`:

- **B-01:** a "Cash with coaches: X — settle" line on the order campaigns widget. No `cash-custody` call in
  `payments/widgets/dashboard/`; the cash handover widget exists only on the phone (`club-today-cash-handovers`).
- **B-34:** an "Open on the phone" header link on the club events list. Not found.
- **P-07:** the event page's "Tournament · {club}" line and "Questions: call the club, {phone}". Not found in the
  catalogs.
- **B-07 and B-04:** a terms column on management contracts and a "club logo" caption on sections. Not re-checked;
  re-check them before filing.

Each item is an S UI story, with no Ask First and no lawyer item. The value is small: these are polish items for the
administrator (desktop) and the guest.

### P8 — Refresh the parked list and the brief's *Later* (rank 8)

The parked list of #24 (body and comments) is partly out of date:

| Item | State on `main` | Proposal |
|---|---|---|
| A guardian's view across several clubs (D14, N10) | built: E39 #1077 | remove from *Later* |
| Volunteer duty sign-up (N16) | built: E36 #1074 | already moved (D51); remove from the list |
| Push with a native app (D09, N02, N12) | push in the web app (E38) and the Android app on Google Play (E40, TWA) | superseding row: covered for Android; iOS stays later |
| Substitution and coach-settlement automation (A05) | built (spec 2026-12-13) | remove |
| Online payment for renters (N05) | not built; the club's own Stripe exists | keep parked (little value for kids' clubs) |
| Receipts and invoices for order campaigns (D23, N17) | not built | keep parked: needs the company and KSeF |
| Projects beyond grant settlement | not built; grant settlement is Enterprise (owner decision 2026-12-09 on #1344) | keep parked |
| Fixture import (REQ-039, #593) | not built | see P9 |
| A club's own domain (Q-M02) | not built | keep parked until production runs on the VPS with on-demand TLS (D47) |

One docs PR updates the brief's *Later* line and posts the refreshed list on #24. **Ask First:** none (it changes no
decision, it records them).

### P9 — Fixture import (REQ-039), still parked (rank 9)

- **Gap:** confirmed not built (`activities/data/entities.ts:40`: the fixture fields "arrive with their stories").
  AC-039 and the club spec's two generic criteria stay open on it.
- **Why listed:** it is parked "until after the pilot" (#593). A football club that starts in January types the
  spring round by hand, which is about 10–15 matches a team, so the owner may want to re-time it once the first club
  is live. It is not proposed for January.
- **Size:** M. **Ask First:** a migration is likely (fixture fields on activities). **External:** PZPN's terms forbid
  scraping (V-14), so the import is a manual file only. **Lawyer:** none.

## Not proposed for building here

### Enterprise (private repository, D-063)

Grant settlement E41, staff checks E42, equipment E43, skills E47, the host venue view E50, operator usage statistics
phases 2–3 (E45) and the operator CRM E46 (owner decision 2026-12-18, #1739) are built in the private Enterprise
repository. The public gap for them is limited to the spec notes of P5. #1750 (moving the usage code out of
`pilot_register`) is already labelled and in progress. In the grant settlement spec, which is a Draft, Q-G01
recommends core while the owner decided Enterprise. The spec should record that answer when it moves.

### Owner and external items (no builder story)

- **Pilot club:** Q18 (which club), Q01 (who runs the rollout), Q04 (its facility rules).
- **Company:** B-007 (Vereino sp. z o.o.), which signs the processing agreements, the Play publisher account,
  Facebook App Review and the Google consent-screen verification (#849).
- **Hosting:** buy the VPS plans and confirm the data centre (E33), unseal Vault and cut over on production (#740),
  choose the penetration tester (#743).
- **Outside reviewers:** content reviews of the exercise starter sets (Q-EX15); V-O1, V-O2, Q-SZ01 and Q-SZ02 with a
  certified club.
- **Staging steps:** `delete-club` of the test club on or after 2027-01-08 (#852); the Enterprise staging image end
  to end (#853).

### Already in flight

- #1664 (anonymization leaves personal data in the audit log; security, labelled). It must land before real data.
- #1750 (usage code out of `pilot_register`).

## Questions for the owner

1. Approve P1–P5 as the January set, in this order? P1 and P3 are the only code. P2, P4 and P5 are docs.
2. P1: is a single reminder after 5 days right, or no automatic reminder at all (coaches chase families at training)?
3. P6: should the calendar feed get a spec now (Ask First: migration, a sessionless token lookup, a new contract), or
   wait until the first club has run for a month?
4. P8: may the brief record "push with a native app" as covered for Android by E38 and E40?
5. P9: keep the fixture import parked until after the pilot, or re-time it to the first football club's spring round?
