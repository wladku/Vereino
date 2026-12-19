# Run: PR #1753 — the Enterprise overlay drops the public module folders the package ships (#1750)

- **Trigger:** cezar run `4f8f3d93-41a6-4e64-8ef6-f8090b8afd11` (workflow `vereino-pr`), skill `om-auto-fix-pr`, on the
  owner decision of 2026-12-19 on PR #1753 (extend the PR: the overlay removes the public
  `packages/app/src/modules/pilot_register`, with a unit test).
- **Issue / PR:** #1750 / #1753, branch `chore/issue-1750-usage-statistics-enterprise-switch` (worked on a detached HEAD).

## Steps and decisions

1. Duplicate guard: no other queued or running run for #1753.
2. When the run started, the branch already held the change: commit `76b49a4` (pushed from the owner's session at
   21:13). It adds step 4a to `scripts/enterprise-overlay.mjs`: `dropShadowedAppModules` removes every public
   `packages/app/src/modules/<id>` folder whose id the package ships in `packages/enterprise/src/modules/<id>` (today
   `pilot_register`) and logs it. There are three new tests in
   `packages/app/scripts/__tests__/enterprise-overlay.test.mjs`. The run reviewed this commit and did not write a
   second copy of it.
3. Review: no public source outside `pilot_register` imports `@/modules/pilot_register/...`, so removing the folder breaks
   no other module's import. Folders the package does not ship and plain files are left alone. A build without the
   package is unchanged (`dropShadowedAppModules` returns `[]` when either folder is missing). The overlay only runs on a
   throwaway checkout and commits nothing.
4. The owner's Windows run could not confirm one older symlink test. This run executed the whole file on Linux.

## Commands and results

- `node --test packages/app/scripts/__tests__/enterprise-overlay.test.mjs`: 16 tests, 16 passed (including
  `linkPackagesNodeModules`, which failed on Windows).
- `yarn verify`: "all 27 step(s) passed" (including `test:scripts`).
- `yarn guard`: the same 10 `test-deleted` findings as before (usage tests removed by #1750). The owner approved them
  with `guard-approved` on 2026-12-19. The overlay change adds no finding.

## Files changed

- this run log (the overlay change itself is commit `76b49a4`)

## Open problems / next steps

- `do-not-merge` stays until the owner's QA of the pair passes; the owner removes it.
- Commit `76b49a4` carries no `Signed-off-by` line; fixing it would need a force-push, which this run may not do.
