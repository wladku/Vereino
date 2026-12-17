# Run: PR #1679 — gate failed at lint after the second retry (issue #1676)

- **Trigger:** Cezar run `f2ede646-e047-4cf9-a9d0-223a99463c4b` (`om-auto-fix-pr`, workflow `vereino-pr`): required check `gate` concluded FAILURE on head `bc626dd53`, PR labelled `merge-train-failed`.
- **PR:** https://github.com/wladku/Vereino/pull/1679 — **Issue:** https://github.com/wladku/Vereino/issues/1676
- **Branch:** `fix/issue-1676-public-groups-youngest-first` (detached HEAD, pushed with `git push origin HEAD:<branch>`).
- **Previous runs:** `.ai/runs/2026-12-16-pr-1679-merge-train-retry.md`, `.ai/runs/2026-12-17-pr-1679-merge-train-retry.md`.

## Goal

Make the `gate` check green again on #1679.

## Steps

1. Duplicate guard: no other queued or running run for #1679 or #1676.
2. CI run 49938758625, job `gate`: `yarn verify` failed at `lint` with one error:
   `packages/app/.ai/qa/tests/club_core/ISSUE-485-home-route-and-titles.spec.ts 134:64 Invalid type "number" of template literal expression @typescript-eslint/restrict-template-expressions`.
   The line came from the previous retry run's clean-up fix, which ran `tsc`, `qa-texts:check`, `lessons:check`, `guard` and the integration test, but not ESLint.
3. Fix: `${released.status}` → `${String(released.status)}`, wrapped by `yarn format`.
4. `origin/main` had no new commits since the last merge (`cb47db3c8`), so no merge was needed.
5. New lesson `test-only-fix-still-runs-eslint`.

## Commands and results

- `yarn eslint .ai/qa/tests/club_core/ISSUE-485-home-route-and-titles.spec.ts .ai/qa/tests/groups` (in `packages/app`): 0 errors (2 pre-existing warnings in another file).
- `yarn verify`: first run passed `generate` … `lint` (0 errors), then failed at `format:check` (`ISSUE-485-home-route-and-titles.spec.ts is not formatted`: the longer line); `yarn format` wrapped it; `yarn verify --from format:check`: all 21 remaining steps passed.
- `yarn test:integration:vereino --filter ISSUE-485-`: **1 passed (1.9 m)** (before the formatter's line wrap, which changes no behaviour).
- `yarn guard`: no blocking findings; `yarn lessons:check`: valid.

## Open problems

- None from this run; the transient `ECONNRESET` noted by the previous run is still unexplained.
