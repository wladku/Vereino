# Run: issue #1717 — role sync keeps module-declared roles, no derived member for module-owned accounts

- **Trigger:** cezar `vereino-issue` run (issue labelled `cezar`), skill `om-auto-fix-issue` with the repo-local override.
- **Issue:** #1717 (feature, security, risk-high). Ask First approved by the owner on the issue (2026-12-17): additive contract change, additive migration only if needed (none was).
- **Branch:** `feat/issue-1717-role-sync-module-roles`.
- **Spec:** P-05 role sync of `.ai/specs/implemented/2026-10-27-vereino-foundation-primitives.md` (DD-F05); recorded in `.ai/specs/changelog/2026-10-27-vereino-foundation-primitives/2026-12-17-issue-1717-module-roles.md`.

## Steps

1. Duplicate guard: no other queued/running run of #1717. Claimed the issue (assignee, `in-progress`, `🤖` claim comment naming this run).
2. Read the sync: `desiredRoles` (`packages/core/src/roles.ts`), `people/services/role-sync.ts` (the only caller of `syncAuthRoles`; used by the subscriber, the nightly job and account creation).
3. Core: `DesiredRolesInput` gains `declaredRoles` and `moduleOwnedAccount`; new export `isCatalogueAuthRole`.
4. `people`: registry `people.moduleRoles.<module>` (`lib/module-roles.ts` pure rules, `services/module-roles.ts` with `registerModuleRoles` and `moduleRolesForPerson`), read in `desiredRolesForPerson`. Pattern copied from the member destinations of #1700.
5. Docs: core README, people README (*Module roles*), `BACKWARD_COMPATIBILITY.md` entry.
6. Tests: unit tests for `desiredRoles` (declared role kept, catalogue role never declared, module-owned account without member, unchanged default) and `lib/module-roles.ts` (100 %); integration test `ISSUE-1717` for the default on the subscriber and the nightly job paths.

## Decisions

- **Catalogue roles are never module roles.** A module declaring `vereino_member` or `vereino_club_admin` would otherwise pin a catalogue role past the sync; `desiredRoles` ignores such names and `moduleRolesProblem` rejects the declaration (`catalogue_role`) at boot.
- **Declared means "kept when held", never "granted".** The declaring module grants, revokes and seeds its own roles; the sync only stops removing them.
- **Module-owned skips only `hasAccount → member`.** Roles implied by assignments (every assignable role implies `member`) and the payer/maintenance roles stay, as the issue says.
- **`userId` may be null in the subject:** account creation computes the roles before the user exists, so `ownsAccount` is asked there too and the first role list is already right.
- **Invalid declaration fails safe to today's behaviour:** it keeps nothing and owns nothing (`validModuleRoles`); `registerModuleRoles` throws at boot.
- **Integration coverage of the declared paths:** the public build has no declaring module (same situation as #1700), so `ISSUE-1717` pins the unchanged default on both sync paths; the declared and module-owned branches are unit-tested, and the first declaring module brings its own integration test.
- No migration.

## Files

- `packages/core/src/roles.ts`, `packages/core/src/__tests__/roles.test.mjs`, `packages/core/README.md`
- `packages/app/src/modules/people/lib/module-roles.ts`, `lib/__tests__/module-roles.test.ts`, `services/module-roles.ts`, `services/role-sync.ts`, `README.md`
- `packages/app/.ai/qa/tests/people/ISSUE-1717-module-roles.spec.ts`
- `BACKWARD_COMPATIBILITY.md`, spec changelog file, this log

## Commands and results

- `yarn workspace @vereino/core test` — pass, `roles.ts` 100/100/100.
- `npx jest src/modules/people/lib/__tests__/module-roles.test.ts` — 5 passed; `module-roles.ts` 100 % lines/branches/functions.
- `yarn test:integration:vereino --filter ISSUE-1717` — 1 passed (twice; again after the lint fix).
- `yarn verify` — first run failed at `lint` (3 errors: ORM type import in the pure `lib/module-roles.ts` (S4.9), an async arrow without `await` in the unit test, an unnecessary cast in the spec); fixed by making `ModuleRolesDeclaration` generic over the EntityManager (bound in `services/module-roles.ts`). Second run: all 27 steps passed.
- `yarn guard` — no blocking findings.

## Open problems / next steps

- None in scope. A module that declares roles adds its own integration test of the declared and module-owned paths.
