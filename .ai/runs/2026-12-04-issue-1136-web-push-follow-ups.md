# Run: issue #1136 — web push phase 1 review follow-ups

- **Trigger:** cezar task `502695d2` (workflow `vereino-issue`, `om-auto-fix-issue 1136`), issue labelled `cezar` by the owner.
- **Issue / spec / branch:** #1136 (follow-ups of the review of PR #1134, phase 1 of #1123) / `.ai/specs/2026-12-02-vereino-web-push-notifications.md` / `feat/issue-1136-web-push-follow-ups`.

## Steps

1. Duplicate guard: no other queued or running run for #1136. Claimed the issue (assignee, `in-progress`, 🤖 comment naming the run, worktree and branch).
2. Read each item against the code. Item 6 turned out to be built already: the API dispatcher (`src/app/api/[...slug]/route.ts`) charges every authenticated request to the club budget (`readClubRequestLimit`, 429), so only the route's OpenAPI was missing it.
3. Implemented the eight items (below), unit tests, a new integration test, docs and spec text.
4. `yarn generate`, `yarn typecheck`, jest for `web_push`, the integration tests, `yarn verify`.

## Items and decisions

1. **Restore push template:** default applied (the owner may override). A restore keeps its notification type (`activities.occurrence_moved`, no change in `activities`), and the allow-list entry gets a `variants` map keyed by the notification's `titleKey`, a key set in code and never person-written. `…occurrenceMoved.restoredTitle` → template `occurrenceRestored` with parameters `activity`, `date` only: "Trening jednak się odbędzie · {activity} · {date}". The staff-typed venue (`to`) never reaches the lock screen for a restore. A unit test checks that every variant title key still exists in its module's catalog.
2. **Subscribe race:** the insert catches `UniqueConstraintViolationException`, clears the entity manager (drops its own failed row), re-reads the winner's row and confirms it (200), so the two calls answer 201 and 200 on the same id.
3. **Check-then-write races:** the test-push limit counts and inserts in one transaction under `pg_advisory_xact_lock(hashtextextended('web_push.test:<org>:<user>', 0))` (the repo's pattern from `payments`/`facilities`). The preferences save is one `nativeUpdate` with `updatedAt` in the `WHERE`; 0 changed rows → 409 `push_preferences_conflict`. The managed entity is not touched, so no later flush can write it unconditionally.
4. **`sw.js` tap:** `client.navigate()` rejecting (uncontrolled window) falls back to `clients.openWindow(target)`.
5. **Non-retryable refusals logged:** a `failed` outcome from the push service (413, 400, 401, 403 …) logs a warning with ids, status and payload size; never the endpoint or the payload.
6. **429 on `POST /subscriptions`:** documented in the route's OpenAPI (the club budget of the dispatcher).
7. **Device label:** `deviceLabel` answers null for an unknown user agent; the command uses the catalog key `web_push.device.generic` (en "Browser", pl "Przeglądarka").
8. **VAPID cache:** a pair is cached for 10 minutes (missing pair: 1 minute as before), so a Vault rotation reaches every process without a restart; a Vault that does not answer keeps the pair already read. `docs/ops/web-push.md` and the key inventory row say so (sealed variables still need a rolling deploy).

## Files changed

- `packages/app/src/modules/web_push/`: `lib/categories.ts`, `lib/push-copy.ts`, `lib/delivery-rules.ts`, `commands/subscriptions.ts`, `services/{outbox,own-rows,preferences,directory,vapid}.ts`, `api/subscriptions/route.ts`, `i18n/{en,pl}.json`, unit tests (`lib/__tests__/{categories,push-copy,delivery-rules}.test.ts`, `services/__tests__/allow-list-registered.test.ts`)
- `packages/app/public/sw.js`
- `packages/app/.ai/qa/tests/web_push/ISSUE-1136-web-push-follow-ups.spec.ts` (new)
- `docs/ops/web-push.md`, `docs/compliance/key-inventory.md`
- spec text (lock-screen parameters) + `.ai/specs/changelog/2026-12-02-vereino-web-push-notifications/2026-12-04-issue-1136-review-follow-ups.md`
- this run log

## Commands and results

- `yarn generate`: ok. `yarn typecheck`: ok.
- `npx jest src/modules/web_push`: 11 suites, 49 tests passed.
- `yarn test:integration:vereino --filter ISSUE-1136-web-push-01` first answered "No tests found": the filter matches the spec file name, not the test title. `--filter ISSUE-1136-web-push-follow-ups`: 1 passed (1.4 m), first run.
- Existing web push tests, each locally: `ISSUE-1123-web-push-api` 1 passed (1.4 m), `ISSUE-1123-web-push-delivery` 4 passed (1.8 m), `ISSUE-1123-web-push-profile` 2 passed (1.4 m).
- `yarn verify`: all 25 steps passed.
- Lesson added: `integration-filter-matches-spec-file-name`.

## Open problems / next steps

- Item 1 is a default the owner may override (another wording, or a separate notification type).
