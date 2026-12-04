# Run: web push phase 1 (E38-S02, #1123)

- **Trigger:** cezar `vereino-issue` run `80665a1a-a4f0-49f2-a14b-bbab860638d2` (om-auto-fix-issue), issue labelled `cezar`.
- **Issue / spec / branch:** #1123 (epic #1076, spec story #1081, D-053) / `.ai/specs/2026-12-02-vereino-web-push-notifications.md`, phase 1 / `feat/issue-1123-push-subscriptions-phase-1`.

## Steps

1. Duplicate guard: no other queued or running run for 1123. Claimed the issue (assignee, `in-progress`, `🤖` claim comment naming this run and worktree).
2. Checked the Ask First items: module and additive migrations pre-approved on #1076; Q-WP01 (`web-push` 4.0.0) and Q-WP02 (five changes outside the module) by default on #1081 (2026-12-03 00:05); Q-WP12 by the owner on #1081.
3. Added `web-push` 4.0.0 to `packages/app` (types declared locally in `types/web-push/`, no `@types` package).
4. Module `web_push`: entities, migration (generated with `yarn db:generate` against a throwaway Postgres container, never a dev or real database; reviewed: three additive, scoped tables), encryption map, club tables + contributor, club jobs `web_push:sweep` / `web_push:cleanup`, pure libs (allow-list, quiet hours, urgency, lock-screen copy, endpoint allow-list, config, outbox rules, pacing, subscription input, client state), VAPID service + `web_push vapid init|status`, sender (request built by `web-push`, sent with `fetch`, no redirects, no proxy, timeout), outbox (enqueue, deliver, sweep, cleanup), queue worker `web_push:deliver`, subscribers `notifications.created` and `auth.user.deleted`, commands (subscribe, remove, preferences, with action-log entries), routes (config, subscriptions, subscriptions/[id], preferences, test, clicks), i18n en/pl.
5. Device side: `public/sw.js` handlers `push`, `notificationclick`, `pushsubscriptionchange`; client helper; `WebPushClient` in `AppProviders` (confirm on app start, sign-out hook); profile section widget on the new spot `vereino:club:profile:sections` in `people`'s profile page; `beforeSignOut` hooks in the `@vereino/ui` member shell.
6. Ops: boot check refuses `VEREINO_WEB_PUSH_ALLOW_TEST_ENDPOINTS` on a deployed host; integration runner turns push on with a run-specific VAPID pair; `.env.example`; Vault policies (app: read; key admin: create/read/update) for `secret/data/web_push_vapid`; key inventory row; `docs/ops/web-push.md`; `web_push.use` in the `member` role catalogue.
7. Tests: unit tests for every `lib/` file (100 %), the allow-list registration test, script tests (boot env, ephemeral env), `@vereino/ui` sign-out hooks (100 %); integration specs `web_push/ISSUE-1123-web-push-{api,delivery,profile}.spec.ts` with a push-service stub that decrypts payloads (RFC 8291); isolation inventory `web_push.json` + seed.

## Decisions

- Urgency reads the session start through the existing `activities.occurrenceFacts` contract instead of adding `activitiesOccurrenceStart` (Q-WP02 item 5 not needed; `activities` unchanged).
- A move is urgent by the session's new start: the move notice carries no machine-readable old start.
- Push language: the device's language stored at subscribe time, else the club default (no user → person lookup).
- A leaving person's rows go through the `auth.user.deleted` subscriber; no separate `people.departure.web_push` contributor.
- `web_push status` (counts across clubs) not built: it would need a new system-scope read not listed in `AGENTS.md`.
- Stale preference saves answer `push_preferences_conflict` (409): `version_conflict` is owned by `pilot_register` and `contracts:check` requires unique codes.
- The subscriptions list marks "this device" by the id the client stored, so no endpoint ever travels in a query string; removal of the current device sends the endpoint in a JSON body.
- In Vault mode the sealed variables serve until the Vault entry exists (the integration runner's Vault lane relies on it).
- The default VAPID subject is the project site when no contact address is configured (the secrets check refuses a real mailbox in code).

## Commands and results

- `yarn verify` (run in steps after fixes: lint, secrets, format, contracts, qa-texts, the role test): all steps pass; final full run recorded in the PR.
- `yarn test:integration:vereino --filter ISSUE-1123-web-push-api`: 1 passed.
- `--filter ISSUE-1123-web-push-delivery`: first run 3 passed, 1 failed (TEST-WP04 expected one stub request for the busy device; the stub also records the refused 429 attempt — the assertion was wrong, the behaviour right); after the fix 4 passed.
- `--filter ISSUE-1123-web-push-profile`: 1 passed.
- `--filter ISSUE-628-cross-club-isolation` (with the new `web_push` probes): 1 passed.
- `--filter TEST-M07-club-export-delete-restore` (the three tables in the club export and deletion): 1 passed.
- `--filter E31-S01-installable-web-app` (`sw.js` changed; no permission prompt without a tap): 4 passed.

## Open problems / next steps

- Staging exit gate (real Android phone, 410 on uninstall) is a manual step for the owner after deploy with `VEREINO_WEB_PUSH=on` and `web_push vapid init`.
- Production stays off until Q-WP08 (lawyer).
- Phases 2 and 3: #1124, #1125.
- WP-AC-11 (push off → 409) is covered by unit tests of `lib/config.ts`; the integration runner always runs with push on.
