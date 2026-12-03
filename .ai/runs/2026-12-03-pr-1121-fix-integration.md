# Run: PR #1121 — merge main, fix integration shards 5/9 and 7/9

- **Goal and trigger:** cezar `vereino-pr` run (om-auto-fix-pr) for PR #1121 (issue #1112, open tournaments spec phase 2):
  the required check `integration` failed in shards 5/9 and 7/9. Merge `main` in, fix the failures, never merge.
- **Spec / issue / branch:** `.ai/specs/2026-12-02-vereino-open-tournaments-external-sign-up.md`, #1112,
  `feat/issue-1112-public-sign-up-confirmation` (stacked on #1116, base `feat/issue-1111-open-event-setup`), worked on a
  detached HEAD and pushed with `git push origin HEAD:feat/issue-1112-public-sign-up-confirmation`.

## Steps

1. Duplicate guard: no other queued or running run for PR 1121. Claimed the PR (assignee, `in-progress`, 🤖 comment).
2. Merged `origin/main` (clean, no conflicts); `origin/feat/issue-1111-open-event-setup` was already contained.
3. Read the failing jobs of run 47113289454:
   - shard 5/9, `ISSUE-629-retire-club-schedules.spec.ts:129` (TEST-M06): `Expected: 28, Received: 30` sweep schedules.
     The PR declares two new club job types (`open_events:expire-unconfirmed`, `open_events:daily` in
     `open_events/lib/club-jobs.ts`), each with one sweep schedule — a test bug, the count was not updated.
   - shard 7/9, `TEST-N01-club-sidebar-group.spec.ts:207`: the Classes group (`groups.nav.group`) shows
     `/backend/open_events/entries` after `/backend/activities/club-events`. The page's `pageOrder: 26` places it there on
     purpose (B-OE1, the entries next to the club events they belong to) — the older test was not updated (AGENTS.md:
     a new menu item updates the older tests that assert the menu).
4. Fixed both tests (`SWEEP_SCHEDULES = 30` with the two job types named; the entries item added to the expected list).
5. Read-only review of the PR diff (subagent, fresh eyes). No blocker; one major and several minor findings, each
   checked against the code. Fixed here:
   - major: `GET /api/open_events/entries?state=unconfirmed` listed entries whose e-mail was never confirmed (names, and
     the search over the contact address). `entryListQuerySchema.state` now excludes `unconfirmed` (400) and
     `listEntries` drops it from any state list. TEST-OE02 asserts the 400.
   - minor: a second rejection after an undo reused the e-mail idempotency key `rejected` and was deduplicated; the key
     now carries the time, as the waiting-list key does.
   - minor: confirm did not check `signupAllowedOnInstance`, which the submit checks; it now closes the entry.
   Left for a follow-up issue (non-blocking): duplicate-submit race answering 500 on the unique index; the cancel
   subscriber's fallback to the payload scope; in-memory paging of the B-OE1 list; `categorySummaries` without
   `deletedAt: null`; a stale stats comment; the honeypot `max(200)`.

## Decisions

- The menu position is kept: it is the PR's deliberate `pageOrder`, not an accident; only the test followed.
- `main` merged with a merge commit (no rebase, no force-push).

## Files changed

- `packages/app/.ai/qa/tests/foundation/ISSUE-629-retire-club-schedules.spec.ts`
- `packages/app/.ai/qa/tests/club_core/TEST-N01-club-sidebar-group.spec.ts`
- this run log

## Commands and results

- `yarn test:integration:vereino --filter TEST-N01` — 2 passed (1.5m)
- `yarn test:integration:vereino --filter ISSUE-629` — 2 passed (2.7m) (TEST-M05, TEST-M06)
- `yarn test:integration:vereino --filter TEST-OE02` — 1 passed; `TEST-OE03` — 1 passed; `TEST-OE04` — 1 passed
- `npx jest src/modules/open_events` — 37 passed
- `yarn verify` — first run failed at `format:check` (`commands/entries.ts is not formatted`); after `yarn format`,
  `yarn verify --from format:check` — all steps passed (generate … lint passed in the first run)
- `yarn guard` — no blocking findings

## Open problems / next steps

- #1116 (the base PR) merges first; then this PR's base moves to `main`.
