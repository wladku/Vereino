# Run: PR #2062 — align `@radix-ui/react-select` with the bumped Radix layers

- **Trigger:** cezar `vereino-pr` run for PR #2062 (Renovate, `renovate/production-dependencies-(non-major)`); required check `integration (shard 11/12)` failed, later also `integration (shard 5/12)`.
- **Branch:** detached HEAD at `origin/renovate/production-dependencies-(non-major)`, pushed with `git push origin HEAD:renovate/production-dependencies-(non-major)`.

## Steps

1. Duplicate guard: no other queued or running run for 2062.
2. The head already contained `main` (0 commits behind); nothing to merge.
3. Shard 11: TEST-R04 timed out (360 s) on both tries. The CI trace showed the hang at the second open of the slot dialog's "Kind" Select: `locator resolved to <div role="option"> … element is not stable … element was detached from the DOM, retrying`, until the test timeout.
4. Reproduced locally (`yarn test:integration:vereino --filter TEST-R04`: 2 × 6.0 m, `1 failed`). `main` passes it.
5. Root cause in `yarn.lock`: the PR moved `react-dialog` 1.3.1 → 1.3.6, `react-popover` 1.3.1 → 1.4.1, `react-tooltip` 1.4.1 → 1.5.1 (and `react-menu` 2.3.1), all pinning `react-dismissable-layer@1.2.5` / `react-focus-scope@1.3.5`, while `react-select` stayed at 2.4.1 with `1.2.1` / `1.3.1`. Two layer stacks: a Select inside a Dialog is no longer a nested layer.
6. Shard 5 then failed E08-S06 at the ban dialog: Escape on the incident Select closed the Dialog too, so "Cancel" was never found. Same cause.
7. Moved the `react-select` lock entry to 2.5.1, the release whose pins equal Dialog 1.3.6's (`dismissable-layer 1.2.5`, `focus-scope 1.3.5`, `focus-guards 1.2.2`, `portal 1.3.1`, `presence 1.1.15`); inside `^2.2.2` / `^2.3.7`, no `package.json` change, every dependency already in the lock (no new package name). `yarn install --mode=update-lockfile` pruned the orphaned old Radix entries; `yarn install --immutable` clean.

## Decisions

- 2.5.1 and not the latest 2.5.3: 2.5.3 pins `dismissable-layer 1.3.1`, a third version. Matching the release of the already-bumped siblings is the smallest change that leaves one layer version.
- Lock-only hold inside declared ranges, the same technique as the earlier commits for `mammoth` and `ai` on this PR.

## Files changed

- `yarn.lock`
- `.ai/lessons/radix-primitives-share-one-layer-version.md`
- `.ai/runs/2026-12-28-pr-2062-radix-select-layers.md`

## Commands and results

- `yarn test:integration:vereino --filter TEST-R04` before the fix: `1 failed` (2 × 6.0 m); after: `1 passed (2.8m)`, test 23.5 s.
- `yarn test:integration:vereino --filter E08-S06` after the fix: `1 passed (3.4m)`, test 24.3 s.
- `yarn guard --base origin/main`: "No blocking findings."
- `yarn verify`: "all 28 step(s) passed".
- `yarn lessons:check`: valid.

## Next steps

- CI reruns on the push; the merge train picks the PR up when it is green.
