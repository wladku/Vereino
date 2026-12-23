# Run: issue #1936 — "Start of the club" shows a Families invited step

- **Trigger:** cezar `vereino-issue` task `e2a0ec30` (label `cezar` on #1936, opened by the owner), skill `om-auto-fix-issue` with the repo-local override.
- **Spec:** `.ai/specs/implemented/2026-12-19-vereino-club-start-checklist.md` (REQ-CS03, *Architecture* → "How E53 adds families invited", Q-CS09); E53: `.ai/specs/2026-12-19-vereino-family-invitations-after-import.md` (DD-FI06).
- **Branch:** `feat/issue-1936-start-of-club-families-step`.

## Steps

1. Duplicate guard: no other queued or running run for #1936. Claimed the issue (assignee, `in-progress`, `🤖` comment naming the run, worktree and branch).
2. `@vereino/core`: `families_invited` in `ClubStartStepKey` and in `CLUB_START_STEPS` at position 5.5 (module `people`, optional, href `/backend/people/invitations`).
3. `people/lib/start-steps.ts`: new fact `familyContactStates` and the rule; `people/services/start-steps-contributor.ts` reads it (guardianships valid today of today's participants, active persons, `accountStates` of the contacts with a linked user; no e-mail is read). en/pl title and hint ("after the import").
4. Unit tests: core catalogue/fold (TEST-CS01; the former test-only 5.5 entry is now the real one), `people` rule, `club_core` service (eleven/nine lines; the test-only catalogue entry renamed `test_only_step` so it no longer shadows a real key).
5. Integration tests extended: TEST-CS04 people part (a child in the group with a guardian without an account leaves the step open; `POST /api/people/invitations/bulk` turns it done), TEST-CS02, TEST-CS05 widget (optional line, its hint in en/pl) and TEST-CS04 payments part (eleven lines).
6. Spec changelog files for both specs.

## Decisions

- **Optional**, as the issue's autonomous default (the owner may override on the issue).
- **Rule:** done once a family of today's participants has a contact (an active guardian, or the participant without one — the DD-FI06 reading of the joined counter) with an `invited` or `active` account. There is no stored marker of "sent through the bulk invitation" (each bulk invite runs the existing `create_account` body; the `{ bulk: true }` audit context is encrypted and must not be filtered in SQL), so any invitation sent or any family that joined counts — the issue's "(or an account that already joined)".
- **Without `groups`** the step does not apply (left out), like the coach steps: the bulk invitation needs groups.

## Results

- `yarn workspace @vereino/core test`: 333 passed, coverage 100 %.
- `jest` on `people/lib/__tests__/start-steps.test.ts` and `club_core/services/__tests__/start-checklist.test.ts`: 10 passed.
- `yarn typecheck`: exit 0 (after `yarn generate`).
- `yarn test:integration:vereino --filter ISSUE-1844`: 1 passed (1.9m).
- `--filter ISSUE-1843-start-checklist-widget`: 1 passed (3.0m).
- `--filter ISSUE-1845`: 1 passed (2.0m).
- `--filter ISSUE-1843-start-checklist.spec`: 2 passed (2.5m) (both tests of the file; `--filter TEST-CS02` alone matched only `activities/TEST-CS02-cover-automatic.spec.ts`).
- `yarn verify`: see the PR.

## Open problems / next steps

- None. The owner may switch the step to required (one boolean in the catalogue and the tests).
