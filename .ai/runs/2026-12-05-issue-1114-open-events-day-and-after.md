# Run: issue #1114 — open tournaments phase 4, the day and after (E37-S05)

- **Goal and trigger:** cezar run `f4133a69` (workflow `vereino-issue`, re-queued after the phase 3 PR merged) for
  #1114: the start list as CSV and an A4 print page, check-in on the phone with the fee state, final standings of team
  categories, and the public team list and standings (open tournaments spec phase 4,
  `.ai/specs/implemented/2026-12-02-vereino-open-tournaments-external-sign-up.md`).
- **Branch:** `feat/issue-1114-open-events-day-and-after`. The earlier stopped run `a019c585` left a local-only branch
  `feat/issue-1114-start-list-standings` at an old `main` commit (no remote, no worktree); this run left it alone and
  used a new name.
- **Approvals checked before code:** additive migrations of `open_events` — owner on #1075 (2026-12-02); no other
  module's contract changes; no dependency (Q-OE08: print page, no PDF library); Q-OE08 and Q-OE09 defaults apply
  under the auto-decide policy of #1075. Phase 3 (#1113) merged as `8681f60d` before this run claimed the issue.

## Steps

1. Duplicate guard: no other queued or running run of #1114. Claimed the issue (assignee, `in-progress`, `🤖` claim
   comment naming this run, worktree and branch).
2. Data: check-in columns on `open_events_entries` (`checked_in_at`, `checked_in_players` 1–60, `checked_in_by_user_id`),
   `players_checked_in` on `open_events_category_stats`, the new table `open_events_standings` (place 1–200, one live
   row per entry, `published_at`), listed in `lib/club-tables.ts`. Migration `Migration20261205223942_open_events`
   generated offline with `yarn db:generate`, header and the missing `drop table` of `down()` added.
3. Pure rules with tests (`lib/__tests__/day-and-after.test.ts`): `lib/check-in.ts` (window: event day − 1 … end + 1
   in the club zone; stored values; counter), `lib/start-list.ts` (order of acceptance, `;` CSV with a BOM, formula
   neutralising, file name), `lib/standings.ts` (BR-OE10 validation, version, order); `entryCounts` counts the players
   checked in; new paths in `lib/paths.ts`.
4. Services: `services/day.ts` (start list, category standings, the organised category), `services/public-results.ts`
   (accepted teams in acceptance order, individual counts, published standings — plain columns only), the board in
   `services/views.ts` extended (published standings keep the block after sign-up is off), the deletion of entries
   also deletes their standings and the stats keep the players checked in (`services/entries.ts`).
5. Commands (`commands/day.ts`): `open_events.entries.check_in` and `open_events.standings.save`, both undoable; the
   entry snapshot gains the check-in (ids and times only).
6. Routes with `metadata` and `openApi`: `GET /api/open_events/events/{clubEventId}/start-list` (JSON or CSV),
   `PUT /api/open_events/entries/{id}/check-in`, `GET|PUT /api/open_events/categories/{id}/standings`; isolation probes
   in `inventory/open_events.json`.
7. UI: M-OE4 check-in page (per-row request with retry and a "Not saved" mark, one-tap "Paid in cash"), M-OE5 print
   page (A4, a page per category, CSV download), M-OE6 standings page, links on the entries list, the public block's
   team list, counts and standings; en and pl catalogs.
8. Tests: TEST-OE06 (new), TEST-OE07 extended (standings deleted, players checked in counted).
9. Docs: module README, `docs/compliance/retention.md` R28, spec changelog file; the spec set to `Implemented` and
   moved to `implemented/` (the last phase), links fixed in the README, `legal-verification.md` and D-052.

## Decisions

- **Check-in window** uses the open event's cached `event_starts_at` / `event_ends_at` (refreshed by the club event
  subscribers and the daily job) and the club's time zone; an event without a start has no window. New error
  `check_in_closed` (409). A check-in of an entry that is not accepted answers `entry_state_conflict`.
- **Standings version**: the latest `updated_at` of the category's standings rows; `updatedAt: null` while it has none
  (the save replaces the whole set under a row lock of the category). Publishing with no place is refused
  (`standings_invalid`); ties are allowed, places go up to the number of accepted teams.
- **Public block after sign-up is off**: published standings keep the block visible (otherwise switching sign-up off
  after the event would hide the results).
- **CSV** follows the spec (`;`, BOM); amounts use the reader's decimal separator (comma in Polish), formulas and the
  leading `+` of phone numbers are neutralised with an apostrophe (spreadsheet injection).

## Commands and results

- `yarn db:generate` — `open_events: generated Migration20261205223942_open_events.ts` (no database: the encryption
  backfill check was skipped, `ECONNREFUSED`).
- `npx jest src/modules/open_events/lib --coverage` — 8 suites, 66 tests passed; `open_events/lib` 100 % statements,
  branches, functions and lines.
- `yarn typecheck` — first run: `CheckInPage.tsx(356,32): error TS2322: Type '"info"' is not assignable to type
  'AlertStatus | undefined'` → `information`; then green. `npx eslint src/modules/open_events` — two findings fixed
  (an unnecessary assertion, the deprecated `React.FormEvent`).
- `yarn route-isolation:check` — `385 route(s), 810 probe(s), 0 problem(s)`.
- `yarn test:integration:vereino --filter TEST-OE06` — `1 passed (1.8m)` on the first run (with the A4 PDF of the
  print page: two pages for two categories).
- Regression, `--no-build`, one id per run: TEST-OE07 (extended) `1 passed`, TEST-OE01 `1 passed`, TEST-OE05
  `1 passed`, TEST-OE04 `1 passed`, TEST-OE03 `1 passed`, `ISSUE-628-cross-club-isolation` `1 passed (3.7m)`.
- `yarn verify` — first run failed at `lint`: `TEST-OE06-start-list-check-in-standings.spec.ts 193:13 error React Hook
  "useLocale" may be executed more than once` (the test helper's name); renamed to `setLocaleCookie` (lesson
  `test-helpers-never-start-with-use`); second run `all 25 step(s) passed`.
- `yarn guard` — `No blocking findings.`

## Open problems / next steps

- Q-OE11 (lawyer) still blocks production enablement (`OPEN_EVENTS_SIGNUP_PRODUCTION`), not this code.
- Follow-up candidate carried from phase 3: refresh `fee_state` when a treasurer changes an `event_entry` charge
  directly in `payments`.
