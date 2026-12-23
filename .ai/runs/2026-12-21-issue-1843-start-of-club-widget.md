# Run: E54-S02 — phase 1 of the club start checklist ("Start of the club" widget)

- **Trigger:** cezar `vereino-issue` run, 2026-12-21, cezar task `0776983f-0ec7-4c50-9ecb-7cacf1551cdc` (issue labelled `cezar`).
- **Issue / spec:** #1843 (epic E54 #1757); spec `.ai/specs/implemented/2026-12-19-vereino-club-start-checklist.md`, phase 1.
- **Branch:** `feat/issue-1843-start-of-club-widget` (from `main` `8cf811e24`).
- **Goal:** the club administrator's `/backend` shows "Start of the club" with the settings, structure, season, groups and club page steps, each with its state and its page link; the route, catalogue and contributors of phase 1 as the spec lists them.
- **Approval:** Q-CS10 (Ask First: route, widget, `@vereino/core` export, DI tokens) approved by the owner on #1757 (2026-12-21); no migration, table, module, job, event or dependency.

## Steps

1. Duplicate guard: no other queued or running run for #1843. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. `@vereino/core` `club-start-steps.ts`: the ten-step catalogue, `clubStartStepsToken`, the contributor type, `stepsOfModule` and `foldClubStartAnswers` (catalogue as an argument, so a test-only entry folds in: AC-CS03). Unit tests at 100 % (TEST-CS01).
3. `club_core`: `lib/start-checklist.ts` (the `club_core` rules, `settleWithin` with the 3 s limit, the answer shape, widget helpers), `services/start-checklist.ts` (asks the registered contributors in parallel on their own EntityManager forks, logs failures and dropped keys with module and key only), `services/start-steps-contributor.ts` (`clubStartSteps.club_core`), route `GET /api/club_core/start-checklist` (`club_core.manage`, openApi), widget `widgets/dashboard/start-checklist/`.
4. `groups`: `lib/start-steps.ts` and `services/start-steps-contributor.ts` (`clubStartSteps.groups`, season by the club's today through `clubToday`).
5. i18n en/pl in `club_core` and `groups`; isolation inventory probe `read`; `yarn generate`.
6. Integration tests `club_core/ISSUE-1843-start-checklist.spec.ts` (TEST-CS02, TEST-CS03) and `ISSUE-1843-start-checklist-widget.spec.ts` (TEST-CS05).

## Decisions

- **TEST-CS06 is a unit test of the service** (`club_core/services/__tests__/start-checklist.test.ts`) with a fake container: the integration harness has no hook that overrides a DI token in the running app, and a production switch only for a test would be a test hook in shipped code. The spec allows this fallback.
- The route answer always carries `extraHrefs` (empty when none), so the widget never branches on a missing field.
- "Done" for `structure` counts a live place whatever its active flag: the spec names only `club_core_places`.
- The completed line names the club by its short name, read from `GET /api/club_core/settings` only once the list is complete (the route's approved shape has no name); without a short name it reads "Your club is set up".
- "Optional" uses the default `Tag` (a label, not a status); status badges use `StatusTag` from `@vereino/ui` (the repository's lint rule R01.2/R01.8 replaces the spec's `StatusBadge`).
- The vocabulary (D-065) changes only coach/member words; no phase 1 step names those people, so no variant keys were needed.
- Spec status set to `In progress` (first phase PR); the phase is recorded in `.ai/specs/changelog/2026-12-19-vereino-club-start-checklist/2026-12-21-issue-1843-phase-1.md`.

## Commands and results

- `yarn workspace @vereino/core test`: pass, `club-start-steps.ts` 100 % lines/branches/functions.
- `npx jest` on the three new app suites: 15 passed.
- `yarn typecheck`, `yarn typecheck:qa`, `yarn lint` (on the changed files), `format:check`, `route-isolation:check`, `qa-texts:check`, `contracts:check`, `i18n:check-hardcoded --strict`, `ds:check`, `spec-changelogs:check`: pass.
- First integration run (`yarn test:integration:vereino --filter ISSUE-1843-start-checklist`): TEST-CS02 passed; TEST-CS03 failed (`Expected: 401 Received: 403` — the shared `request` context kept the sign-in cookies; now a fresh context, as TEST-SV03 does); TEST-CS05 failed (`club-start-checklist-progress` held only the bar, not the label; the testid moved to a wrapper).
- Second integration run, same filter: `3 passed (2.8m)` (TEST-CS05 38.0s, TEST-CS02 8.4s, TEST-CS03 17.2s).
- `yarn verify` (full gate, after the commit): `[verify] all 28 step(s) passed`.
- `yarn guard`: no blocking findings.
- `yarn test:integration:vereino --filter ISSUE-628-cross-club-isolation` (the new inventory probe): `1 passed (4.5m)`.

## Open problems / next steps

- Phase 2 (`people` steps) and phase 3 (`payments` steps) are separate stories.
