# Run: E54-S03 — phase 2 of the club start checklist (the `people` steps)

- **Trigger:** cezar `vereino-issue` run, 2026-12-22, cezar task `509550e1-d02e-44ba-ba2c-3fcb5db54490` (issue labelled `cezar`).
- **Issue / spec:** #1844 (epic E54 #1757); spec `.ai/specs/implemented/2026-12-19-vereino-club-start-checklist.md`, phase 2.
- **Branch:** `feat/issue-1844-club-start-people-steps` (from `main` `bd2da28f1`).
- **Goal:** the "Start of the club" widget shows the families, coaches and first coach signed in lines, from a `clubStartSteps.people` contributor; the import, coach and sign-in flow turns them done in order.
- **Approval:** Q-CS10 (route, widget, `@vereino/core` export, DI tokens incl. `clubStartSteps.people`) approved by the owner on #1757 (2026-12-21); Q-CS02 and Q-CS11 resolved with the recommended defaults. No migration, table, module, job, event or dependency.

## Steps

1. Duplicate guard: no other queued or running run for #1844. Prerequisites met: spec PR #1842 and phase 1 (#1854) merged. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. `people/lib/start-steps.ts` (`peopleStartAnswer`, pure) with unit tests at 100 %.
3. `people/services/start-steps-contributor.ts` (`clubStartSteps.people`), registered in `people/di.ts`: committed imports (`people_imports.status = 'committed'`), participants and coaches of the club's today through the optional `groups.directory` (`participantIdsOn`, `leaderIdsOn`: `coach` and `assistant`), the coaches' persons with an account, and their active accounts and last sign-ins from `activeAccountSignIns`.
4. `@vereino/core` `club-start-steps.ts`: an additive answer `{ applies: false }`, which the fold leaves out (unit test).
5. `people` i18n en/pl: titles and hints of the three steps; the `families` hint says to create the groups first.
6. `club_core` service unit test: a failing `people` contributor gives `unknown` on its three lines only (phase 2 exit gate, AC-CS07).
7. Integration: new `club_core/ISSUE-1844-start-checklist-people.spec.ts` (TEST-CS04, people part); `ISSUE-1843-start-checklist.spec.ts` (TEST-CS02, TEST-CS03) and `ISSUE-1843-start-checklist-widget.spec.ts` (TEST-CS05) updated for the eight required lines; TEST-CS02 now also checks the membership half of `families`.

## Decisions

- **"Left out without `groups"` needs a way to say so.** The phase 1 fold turned a missing key into `unknown`, so a contributor could not leave one of its steps out. The spec says the coach steps are left out without `groups`; `{ applies: false }` (strictly `false`) is an additive answer that the fold skips. `null` was rejected: phase 1 tests treat `null` as a malformed answer (`unknown`), and a buggy contributor should not hide a line.
- **One account query.** The spec names both `activeAccountUserIds` and `activeAccountSignIns`; the second alone gives the active users and their last sign-in with the same `active` reading, in one query of the contributor's `em`. Calling both would read the same users twice.
- **Families "in a group" means a `participant` membership valid on the club's today** (`groups.directory.participantIdsOn`), the definition the usage statistics use.
- **Coach words follow the club vocabulary (D-065).** The first draft named "coaches" plainly; `yarn verify` failed at `glossary:check` (`"people.startChecklist.steps.coaches.title" names the default words for people and lacks the variant(s) …__instruction, …__classes`). Added whole-sentence `__instruction` and `__classes` variants for the coach titles and hints, and the widget now translates through `useClubVocabularyT(useT(), apiCall)` (the access banner's pattern), so a dance club reads "Instructors"/"Prowadzący".
- Spec status line unchanged (`In progress`); the phase is recorded in `.ai/specs/changelog/2026-12-19-vereino-club-start-checklist/2026-12-22-issue-1844-phase-2.md`.

## Commands and results

- `node --test … src/__tests__/club-start-steps.test.mjs` (core): pass, `club-start-steps.ts` 100 % lines/branches/functions.
- `npx jest src/modules/people/lib/__tests__/start-steps.test.ts`: 4 passed.
- `npx jest src/modules/club_core/services/__tests__/start-checklist.test.ts`: 4 passed.
- `yarn test:integration:vereino --filter ISSUE-1844`: 1 passed (TEST-CS04).
- `yarn test:integration:vereino --filter ISSUE-1843`: first run TEST-CS02 and TEST-CS03 passed, TEST-CS05 failed verbatim `Error: POST /api/people/persons {"error":"Unauthorized"}` (from `createStaff` in the new `finishSetUp`: `signInBrowser` had ended `club.adminToken`, lesson `sign-in-browser-ends-the-api-token`). Fixed by passing the fresh token; `--filter ISSUE-1843-start-checklist-widget`: 1 passed. (`--filter TEST-CS05` matched an unrelated `activities` test of the same id.)
- `yarn verify`: first run failed at `glossary:check` (above); after the vocabulary variants `yarn verify --from typecheck`: every step pass (typecheck … test, test:scripts, build).
- `yarn test:integration:vereino --filter ISSUE-1843-start-checklist-widget` after the vocabulary change: 1 passed.

## Open problems

- None yet.

## Next steps

- Phase 3 (#1757): the `payments` steps.
