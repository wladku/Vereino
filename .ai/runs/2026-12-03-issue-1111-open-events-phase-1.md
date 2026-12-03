# Run log — #1111 open events phase 1 (open event set-up)

- **Goal and trigger:** cezar task `83e5e5f1-124b-4669-9dea-196f15b39887` (workflow `vereino-issue`, event `issue.labeled` `cezar`), skill `om-auto-fix-issue` with the repo override. Implement phase 1 of `.ai/specs/2026-12-02-vereino-open-tournaments-external-sign-up.md` (E37-S02): REQ-OE01, REQ-OE02 without the button; TEST-OE01 and TEST-OE08 for its routes.
- **Issue / spec / branch:** #1111 (epic #1075, spec story #1080); branch `feat/issue-1111-open-event-setup`; worktree `/home/wkuc/vereino-cezar/.ai/cezar/worktrees/83e5e5f1-124b-4669-9dea-196f15b39887`.
- **Approvals checked before code:** new module and additive migrations pre-approved by the owner on #1075 (2026-12-02); `activities.clubEventFacts`, the two club event events and the `club_core` spot by the applied default of Q-OE03 on #1080 (2026-12-03, owner comment). The board route is in the spec's list of sessionless routes.

## Steps

1. Duplicate guard: one run of #1111 (this one). Claimed the issue (assignee, `in-progress`, 🤖 comment naming the run).
2. `activities` (additive, Q-OE03): pure `lib/club-event-facts.ts` (`clubEventSpan`, 100 % unit coverage), DI `activities.clubEventFacts` (`services/club-event-facts.ts`: facts by ids, by public slug or all live events, with the span of the live parts; `clubEventOfOccurrence`), events `activities.club_event.updated` (club event update and its undo, every part command and its undo, a part session moved or cancelled through the two new subscribers `club-event-session-updated|cancelled`) and `activities.club_event.cancelled` (cancel command); the undo of a cancellation emits `updated`.
3. `club_core` (additive, Q-OE03): spot `vereino:public:event:actions` (`{ clubSlug, eventSlug, placement: 'body' }`) after the description of `PublicClubEventView`; the bootstrap profile `public-section` now also covers `/p/<club>/events/<event>` so the spot renders (lesson `club-routes-need-the-member-bootstrap-profile`). `clubCoreDirectory.institutionOptions` gains an optional `type` argument for the partner club picker (DD-OE10; existing callers unchanged).
4. `open_events` module: `index.ts`, `acl.ts` (`open_events.entries.manage`, `open_events.manage`), role seeds in `packages/core/src/roles.ts` (club_admin `open_events.*`, coordinator and coach `open_events.entries.manage`), `modules.ts`, `vereino-modules.json`; entities `OpenEvent`, `OpenEventCategory`, encryption of the contact; migration generated offline from an empty seed snapshot (`DATABASE_URL` unreachable; a second `db:generate` reports no changes) with a header and `down()`; pure `lib/setup.ts`, `lib/organisers.ts`, `lib/board.ts`, `lib/list.ts`, `lib/error-codes.ts`, `lib/club-tables.ts` (100 % unit coverage); `services/directory.ts`, `services/views.ts`, `services/club-event-sync.ts`; command `open_events.events.save` (undoable); routes `GET /api/open_events/events`, `GET|PUT /api/open_events/events/{clubEventId}`, `GET /api/open_events/public/{club}/events/{event}/board`; subscribers on the two club event events; club data contributor in `di.ts`.
5. UI delegated to one subagent with disjoint files (`open_events/components/**`, `frontend/**`, `widgets/**`, `i18n/**`) and a fixed test-id contract: member frame, M-OE1 list, M-OE2 set-up form, P-OE1 widget, en/pl catalogs.
6. Tests: `TEST-OE01-open-event-setup.spec.ts`; isolation seed `seed-open_events.ts` and `inventory/open_events.json` (TEST-OE08 for these routes).

## Decisions

- **Organiser rule written as pure logic, not `authorizeScoped`:** BR-OE5 mixes a section grant, "every coordinator for a whole-club event" and named persons (`self` grant matched against a list); the command checks it with `lib/organisers.ts` and refuses with 404, and checks the version itself (400 `lock_token_required`, 409 `optimistic_lock_conflict`).
- **Named organisers cannot rename organisers:** from anyone but an administrator or a coordinator of the section, `organizerPersonIds` is ignored (kept as stored).
- **No navigation entry in phase 1:** the spec reaches `/club/open-events` through the Today tile (M-OE1), which is phase 2 (#1112); adding a "More" entry would change the shared member navigation of every module. Phase 1 pages are reached by URL.
- **Production flag `OPEN_EVENTS_SIGNUP_PRODUCTION` deferred to phase 2:** it guards the sign-up routes (TEST-OE02); phase 1 has no sign-up button or form.
- **Cache refresh keeps the organiser's version:** the subscribers update `event_starts_at`, `event_ends_at`, `cancelled_at` with `nativeUpdate`, so a club event change never makes the organiser's open form stale.

## Commands and results

- `npx jest src/modules/open_events src/modules/activities/lib/__tests__/club-event-facts.test.ts --coverage` → 4 suites, 22 tests passed, 100 % on the new lib files.
- `yarn db:generate` (offline) → `open_events: generated Migration20261203113042_open_events.ts`; rerun → `open_events: no changes`.
- `yarn typecheck` → pass. `yarn route-isolation:check`, `di-commands:check`, `glossary:check`, `settings-prefixes:check`, `spec-changelogs:check` → pass. `contracts:check` → failed only on the missing i18n catalogs (UI step pending at that point).

- UI subagent report: `yarn generate`, `yarn typecheck`, eslint on its files, `format:check`, `ds:check`, `i18n:check-hardcoded --strict`, `qa-texts:check`, `glossary:check` → pass. After integration: `contracts:check` → 0 problems.
- `yarn test:integration:vereino --filter TEST-OE01` → first run failed: `Error: {"error":"Unauthorized"}` at the API read after the browser sign-in (the browser sign-in ends the user's API token, lesson `sign-in-browser-ends-the-api-token`); fixed with `getAuthToken` from the returned password → `1 passed (1.5m)`.
- `--filter ISSUE-628` (TEST-OE08 with `inventory/open_events.json`) → `1 passed (3.2m)`.
- Older tests of the public club event page (new spot, bootstrap profile): `TEST-T09` → 1 passed, `TEST-T14` → 1 passed, `E20-S08` → 1 passed.
- `yarn verify` → all 25 steps passed. `yarn guard` → no blocking findings.

## Mistakes

- One `yarn generate` log was written to the shared `/tmp` by mistake and deleted at once; every later temporary file went to a private `mktemp -d` directory under `$HOME/tmp`.

## Open problems / next steps

- Phase 2 (#1112): entries, confirmation and status links, the sign-up button and form, the Today tile, jobs, production flag.
