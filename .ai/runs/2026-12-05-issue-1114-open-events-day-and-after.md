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

(filled in below as the run proceeds)

## Open problems / next steps

- None known yet.
