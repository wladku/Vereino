# Run: PR #1709 integration shard 3/9 failure (#1690)

- **Goal and trigger:** cezar `vereino-pr` run; the required check `integration (shard 3/9)` concluded FAILURE on head `d72d89a7a` of PR #1709 (branch `feat/issue-1690-exercise-library-training-outlines`).
- **Issue / PR / branch:** #1690 / #1709 / pushed as `HEAD:feat/issue-1690-exercise-library-training-outlines`.

## Steps

1. Duplicate guard: no other queued or running run for #1709/#1690.
2. Read the shard log (job 154343058484): 81 passed, 1 failed — `TEST-O05` (`training/TEST-O05-outline-on-the-phone.spec.ts:154`), failed on the first try and on retry, so not a flake.
   Error: `page wider than 320 px by 40 px: button[data-testid="training-exercise-save-to-library"] right=358 "Zapisz w moich ćwiczeniach — Część wstęp"; …`
3. Cause: the PR added a "Save to my exercises" button to each exercise header of the club outline editor (`OutlineEditorPage.tsx`). The header row (`flex items-center justify-between`) did not wrap, and the platform `Button` keeps its text on one line, so the Polish label plus "Usuń" pushed the page 40 px past a 320 px viewport.
4. Fix: the header row wraps (`flex-wrap`), the button group may shrink (`min-w-0`), and the save button may break its text (`h-auto whitespace-normal`, still `min-h-11`).
5. Merged `origin/main` (1 commit behind) into the PR head.

## Files changed

- `packages/app/src/modules/training/components/club/OutlineEditorPage.tsx`

## Commands and results

- `yarn test:integration:vereino --filter TEST-O05` (with the fix, after the merge of `main`) — `1 passed (2.3m)`.
- `yarn test:integration:vereino --filter TEST-EX02` (the other phone test of this button) — `1 passed (2.3m)`.
- `npx eslint` and `npx prettier --check` on the changed file — clean.

## Open problems / next steps

- None known; CI reruns on push.
