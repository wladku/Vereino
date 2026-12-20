# Run: personal calendar feed, phase 1 (E56-S02 #1827)

- **Trigger:** cezar run `cc2f89fe` (`/om-auto-fix-issue 1827`), the issue labelled `cezar` by the owner.
- **Spec:** `.ai/specs/2026-12-19-vereino-calendar-subscription-feed.md`, phase 1 (status left `Draft`: see *Open problems*).
- **Branch:** `feat/issue-1827-guardian-member-calendar-feed`.
- **Approvals:** owner comment on #1771 (2026-12-20): Q-CF10…Q-CF12 (Ask First: the token lookup and access-state
  reader, the migration, the in-house ICS writer) and the defaults of Q-CF01…Q-CF09 and Q-CF13. L-CF1 and L-CF2 block
  only the production switch-on; the feature stays behind `VEREINO_CALENDAR_FEEDS`.

## Goal

Build phase 1 exactly as the spec lists it: a guardian's and an adult member's own calendar feed (wards and self), the
P-10 token, the sessionless feed route on the club's own address, the profile section and calendar link, the
retention, departure, account-deletion, data-export and club-deletion paths, and the tests TEST-CF01…CF07, CF11 and the
guardian parts of CF09. Phase 2 (coach) is out of scope; TEST-CF08 and the exit gate are manual on staging.

## Steps

1. Duplicate guard: only this run was queued or running for #1827. Claimed the issue (assignee, `in-progress`, claim
   comment).
2. Pure writer and rules `activities/lib/calendar-feed.ts` (window, perspectives, addresses, status, title, location,
   RFC 5545 escaping and folding, the document) with unit tests at 100 %.
3. Entity `CalendarFeed` (`activities_calendar_feeds`), migration `Migration20261220221124_activities` generated with
   `yarn db:generate` offline (reviewed, a hand-written `down()`; never applied to any database), the club tables entry
   and the DI value `activities.calendarFeeds` (P-10, `until_expiry`, 365 days, dedicated table).
4. Refactored `services/calendar.ts` (`memberCalendar` feed mode, `staffCalendar` exported for phase 2);
   `services/calendar-feeds.ts` (the one system-scope lookup after the D-024 host lookup, the access-state read, the
   active-holder check, the render, `last_read_on` once a day); the four commands (`replayable: false`, no address or
   hash in any log); the member routes `/api/activities/calendar-feed` (+ `/reissue`) and the feed route
   `/api/activities/calendar-feeds/{token}` (switch first, per-client and per-token limits, one 404 for every refusal,
   S8.6 headers, `Referrer-Policy: no-referrer` in `next.config.ts`).
5. Purge in the existing `purge-declaration-links` job, erasure step, `people.person.account_closed` subscriber, data
   export section (A24), validators, error codes.
6. Profile section widget on `vereino:club:profile:sections` with the jump-list anchor, the `/club/calendar` link, i18n
   en and pl.
7. Isolation inventory: the member routes (read, and `exempt` writes that name no record) and the feed route `exempt`
   (host-bound; proven by TEST-CF06).
8. Integration tests (fixture `_fixtures/calendar-feeds.ts`): `activities/TEST-CF01` (CF01 + CF02), `TEST-CF03`,
   `TEST-CF04`, `TEST-CF05` (+ CF07 on a club address), `TEST-CF06`, `TEST-CF09`, `TEST-CF11`; the calendar-feed family in
   `ISSUE-738`; the feed purge in `ISSUE-525`; the jump-list link in `ISSUE-1468`.
9. Docs: the `AGENTS.md` exception (Q-CF10 wording), ropa A24, retention R32, DPIA D-19, the ASVS sessionless
   inventory row, `edge-proxy.md` step 7, `legal-verification.md` L-CF row, `docs/ops/calendar-feeds.md`; the spec
   changelog entry.

## Decisions

- The DI value is only the token-link service: `services/calendar-feeds.ts` reaches `services/calendar.ts`, which
  imports command files, so it must not be loaded from `di.ts` (rule `di-reaches-no-command-file`).
- The feeds of a closed account are deleted by a subscriber on `people.person.account_closed`, because anonymisation
  refuses an open account; the erasure step stays as a backstop.
- The host label is read with foundation's `clubLabelOfHost` (now exported from `@/modules/foundation`), not with
  `club_core`'s `requestHost`: a value import of another module fails the `boundaries` lint rule.
- The wards' first names are sorted alphabetically in the title: TEST-CF03 showed the order followed the random person
  ids.
- An ungranted perspective is accepted and yields nothing (spec *Domain*: "a perspective the user no longer holds
  yields nothing"); only an empty list, an unknown value or `coach` answer 422.
- Test ids: the course fee spec already uses `payments/TEST-CF01…CF09`; every run here filters by
  `activities/TEST-CFxx` (lesson `integration-filter-matches-spec-file-name` updated).

## Commands and results

- `yarn db:generate` (offline; "Skipped the encryption map backfill check: connect ECONNREFUSED") — one migration,
  reviewed, not applied.
- `yarn generate`, `yarn typecheck`, `yarn typecheck:qa` — clean.
- `yarn test` — 342 suites, 4045 tests passed; `yarn test:scripts` — 1142 passed, 0 failed.
- `format:check`, `i18n:check-hardcoded --strict`, `contracts:check`, `qa-texts:check`, `glossary:check` (after
  replacing "zajęcia" with "terminy" in seven Polish texts), `spec-questions:check`, `spec-changelogs:check`,
  `di-commands:check`, `entity-tables:check`, `secrets:check`, `ds:check`, `settings-prefixes:check`,
  `route-isolation:check`, `lessons:check` — clean.
- Integration, first pass (before the last fixes): CF01, CF04, CF05, CF06, CF09 passed; CF03 failed
  (`Expected: "Żaki · Trening Żaków (Hania\\, Kuba)" Received: "Żaki · Trening Żaków (Kuba\\, Hania)"` — fixed by
  sorting the names); CF11 failed (`{"reasons":[{"code":"not_left"}],"code":"anonymize_blocked"}` — the test now
  records the departure before the anonymisation).
- Integration, final pass on the rebuilt app: see *Final integration results* below.

## Final integration results

One production build of the final code, then `yarn test:integration:vereino --no-build --filter <ID>`, one id per run
(2026-12-20/21), every run exit 0:

| Filter | Result |
|---|---|
| `activities/TEST-CF03` (with the build) | 1 passed |
| `activities/TEST-CF11` | 1 passed |
| `activities/TEST-CF01` (CF01, CF02) | 1 passed |
| `activities/TEST-CF04` | 1 passed |
| `activities/TEST-CF05` (with CF07 on a club address) | 1 passed |
| `activities/TEST-CF06` | 1 passed |
| `activities/TEST-CF09` | 1 passed |
| `ISSUE-525-dead-link` | 1 passed |
| `ISSUE-738-sessionless` | 4 passed |
| `ISSUE-1468-profile` | 1 passed |
| `ISSUE-628-cross-club` | 1 passed (4.8 min) |
| `activities/TEST-008-role` | 1 passed |
| `ISSUE-483-today` | 1 passed |
| `TEST-014-member-declaration` | 1 passed |

`yarn guard`: no blocking findings; one warning (`AGENTS.md` changed: the Q-CF10 exception entry).

## Open problems and next steps

- **Definition of Ready.** The spec is still `Draft` on `main` and #1827 carries no `phase-ready`. The repo override of
  `om-auto-fix-issue` (§6) says such a story stops before any change, even though the owner's `## Owner decision`
  comment on #1771 (2026-12-20) approves every blocking question and Ask First item of the phase. This run noticed the
  rule only after the phase was built. It left the spec status `Draft`, committed locally, and asked the owner whether
  to push and open the PR.

- TEST-CF08 (Google Calendar on Android, Apple Calendar on iOS, Outlook) and the phase 1 exit gate need staging with
  `VEREINO_CALENDAR_FEEDS=on`; the measured refresh times go into the profile text.
- The migration must be applied by the owner's deploy; production stays off until L-CF1 and L-CF2 are answered.
- Phase 2 (coach perspective) is a separate issue.
