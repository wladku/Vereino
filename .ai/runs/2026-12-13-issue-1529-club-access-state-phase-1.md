# Run: #1529 phase 1 — the club access state in `club_core`, written by `pilot_register`

- **Trigger:** cezar `vereino-issue` run `6dfa8e7a-3120-4f0d-b773-cc3b4a813f32` (issue labelled `cezar`, 2026-12-13), after the owner approved Q-AS01 and Q-AS02 on #1529 ("Owner decision (2026-12-13)").
- **Skill:** `om-auto-fix-issue` (feature route, spec exists) with the repo-local override.
- **Spec:** `.ai/specs/2026-12-13-vereino-club-access-state.md` (on PR #1530, merged into this branch so the phase changelog file has its spec; #1530 merges first).
- **Branch:** `feat/issue-1529-club-access-state-core`.

## Goal

Build phase 1 of the spec with no change in behaviour: the club access state (table, command, read service, route,
banner, settings section and club notices) in `club_core`; `pilot_register` becomes its writer. Guards, middleware,
the public-intake seam and the `account_links` hook stay in `pilot_register` (phase 2); usage counter renames are
phase 3.

## Steps

1. Duplicate guard: no earlier active `vereino-issue` run for #1529 (the earlier one, `f7693e09`, is done; the
   `quick-task` run on #1530 is another workflow). Claimed the issue (label `in-progress`, claim comment).
2. Read the spec, the pilot register code (club status, reminders, lapse notices, daily job, widgets, templates) and
   the integration tests that assert them (TEST-PR06, PR07, PR09, ISSUE-1125).
3. `club_core`: entity `ClubAccessState` + migration (offline `yarn db:generate`, reviewed, `down()` added, a second
   run reports no changes), `lib/club-tables.ts` row, pure `lib/access-state.ts` and `lib/access-notices.ts` (100 %
   unit coverage), validators, command `club_core.access_state.set`, `services/access-state.ts`
   (`clubCore.accessState`), `services/access-notices.ts`, route `GET /api/club_core/access-state`, widgets
   `access-banner` / `access-settings` (markup and test ids unchanged), e-mail templates and in-app types (new ids and
   the old `pilot_register.pilot_ending` / `.pilot_lapse` kept registered), catalog keys `club_core.access.*`
   (copied), CLI `club_core access-state clear --slug`.
4. `pilot_register`: `lib/access-state-map.ts` (100 %), command `pilot_register.pilots.sync_access_state`,
   `services/access-state-sync.ts` (post-commit sync, `access-state sync` CLI), the daily job's `sync` step, the
   reminder and lapse-notice steps send only the operator's copy, the old route is a deprecated alias, widgets, club
   templates, club in-app types and their catalog keys removed.
5. `web_push`: `club_core.access_ending` on the push allow-list beside the old type; allow-list test knows the moved
   owner.
6. Tests: fixtures (`DailyRun.sync`, deliveries of `club_core` dispatches, `clubAccessStateOf`), TEST-PR06/PR07/PR09
   adjusted, new TEST-AS01, isolation inventory + seed for the new route, validator unit test.
7. Docs: `AGENTS.md` (new callers of `lookupClubForOffboarding` and `clubsWithJobState`), `BACKWARD_COMPATIBILITY.md`,
   `docs/ops/clubs.md`, `club_core/README.md`, spec changelog file.

## Decisions

- **`notify: false` on the command** for the post-commit sync after an operator change: otherwise a decision that
  moves the end inside a reminder window would send the reminder at once instead of on the next daily run (TEST-PR06
  moves the end by an operator edit). Recorded in the spec changelog.
- **Restriction-notice timestamps** are cleared when the restriction is cleared or a later-starting one replaces it,
  not when the start moves earlier: the register cleared them only with the lapse; TEST-PR09 moves the start earlier
  to simulate time passing.
- **No sync after an undo or a club deletion**: the undo's replay transaction commits after the handler; a deleted
  club's state row goes with its tables. The daily job repairs the state.
- **The club notice's dispatch source** is `club_core:access_state` (the state row); the dispatch keys stay the
  register's, so the unique (organization, key) index keeps a notice from being sent twice across the switch-over.

## Commands and results

- `yarn db:generate` (offline): new `Migration20261213121234_club_core`; second run: `club_core: no changes`.
- Unit: `npx jest src/modules/club_core src/modules/pilot_register src/modules/web_push` — 643 passed; new `lib/` files
  at 100 % line/branch/function coverage.
- `yarn verify`: first runs failed at `lint` (unused variable, `no-base-to-string`, and `boundaries/dependencies`: the
  alias route value-imported `club_core`'s DI token — now a string token with a type-only import), at `format:check`,
  and at `test` (`club-title-catalogs.test.ts`: notification keys must be `<module>.notifications.<notice>.title`;
  renamed to `club_core.notifications.accessEnding|accessRestricted.*`). Then `[verify] all 27 step(s) passed`.
- Integration (one id per run): TEST-AS01 1 passed; TEST-PR07 1 passed; TEST-PR09 1 passed; ISSUE-628 1 passed;
  ISSUE-629 2 passed. TEST-PR06 failed first:
  `expect.poll(() => inAppCount(club)).toBe(1) — Expected: 1, Received: 0`; the server log showed
  `foundation:dispatch-deliver received a malformed job; skipped` — the command passed its whole result as the publish
  scope (lesson `dispatch-publish-takes-only-the-scope`). After the fix: TEST-PR06 1 passed; ISSUE-1125 2 passed.
- Final `yarn verify` and `yarn guard` after the fix: see the PR.

## Open problems / next steps

- Phase 2 (guards, middleware, `/club/lapsed`, public intake, `account_links.clubAccess`, TEST-AS02, TEST-AS06) and
  phase 3 (usage counter names) on their own PRs.
- After the deploy of this PR: `yarn mercato pilot_register access-state sync` once (`docs/ops/clubs.md`).
