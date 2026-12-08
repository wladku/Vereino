# Run: PR #1285 (`@tanstack/react-virtual` 3.14.28 → 3.14.31) red CI

- **Trigger:** cezar `vereino-pr` task, skill `om-auto-fix-pr` on PR #1285 (Renovate, no issue), labels `merge-train-failed`; required checks `integration` and `integration (shard 7/9)` failed.
- **Branch:** `renovate/tanstack-virtual-monorepo`, worked on a detached HEAD at `origin/renovate/tanstack-virtual-monorepo` and pushed with `git push origin HEAD:renovate/tanstack-virtual-monorepo` (no force push).

## Steps

1. Duplicate guard: no other queued or running run for #1285.
2. Base: the branch already contained `origin/main` (0 commits behind), so no merge was needed.
3. CI failure (run 47731637007, job 146371807896): one test, `TEST-L07 anonymising a former person` (`people/TEST-L07-anonymise-and-delete.spec.ts:468-471`). The first attempt showed the dialog body "Loading requests…" when the test clicked Anonymise with a wrong last name; the server then answered with the refusal "No request to delete data is recorded." instead of `confirmation_mismatch`. The retry failed earlier, when the dialog did not open in time.
4. Root cause: `AnonymiseAction` in `people/components/ErasurePanel.tsx` enabled the confirm button while the recorded requests were still loading; a submit then sent `requestId: person.id` (no request), which the server refuses as `request_missing`. This is a real user-facing race, independent of the dependency bump (the PR changes only `yarn.lock`; `@tanstack/react-virtual` is not used by the people dialog).
5. Fix: the confirm button is disabled, and the submit handler (also Ctrl/Cmd+Enter) does nothing, while the requests query is loading.
6. Lesson `dialog-preselection-follows-async-options` extended with the submit-while-loading rule.

## Decisions

- Fixed the race on the PR branch rather than rerunning: the failure is reproducible on a slow runner and the fix is contained (one component, no contract change).
- No Ask First item: no dependency, migration, contract or module change beyond the Renovate lockfile bump.

## Files changed

- `packages/app/src/modules/people/components/ErasurePanel.tsx`
- `.ai/lessons/dialog-preselection-follows-async-options.md`
- `.ai/runs/2026-12-07-pr-1285-tanstack-virtual-ci.md`

## Commands and results

- `yarn install --immutable`, `yarn generate`, `yarn typecheck`: pass.
- `yarn test:integration:vereino --filter TEST-L07`: 3 passed (1.9m) — TEST-L07, TEST-L08, TEST-L20 of `TEST-L07-anonymise-and-delete.spec.ts`.

## Open problems / next steps

- The merge train picks the PR up again once CI is green; `merge-train-failed` is the train's label and was left alone.
