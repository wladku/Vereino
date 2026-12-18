# Run: PR #1722 — `merge-train-failed`: the batch failed the unit tests

- **Trigger:** cezar `vereino-pr` run (om-auto-fix-pr) for PR #1722 (issue #1699): the merge train set
  `merge-train/verdict` = failure ("broke a batch on its own") on head `0c7439791`.
- **Branch:** `feat/issue-1699-sign-up-form-documents`, worked on a detached HEAD at its origin tip, pushed with
  `git push origin HEAD:feat/issue-1699-sign-up-form-documents`.

## Steps

1. Duplicate guard: no other queued or running run for #1722/#1699.
2. Batch `ea6304674` (base `8e3b13ac6`, current `main`), CI run 50236632597: the `gate` job failed at `yarn verify`
   step `test`: 2 failures in `club_core/lib/__tests__/pilot-seed-refresh.test.ts`; the integration shards were
   cancelled after it.
3. Cause: a semantic conflict, no textual one. `main` landed #1726 (issue #1724), which fixes the same bug as this PR's
   CI rescue `151b51aaa` (the second pilot refresh of a day declaring two more absences) the other way round: #1726
   lets the next session be a one-off or match the same plan adds (`nextRefreshSession`), while `151b51aaa` excluded
   one-offs from `nextSessionOf`. Merged, the `session.series` filter breaks #1726's tests.
4. Merged `origin/main` (4 commits), no textual conflicts.
5. Resolution: took `main`'s version of the pilot refresh (`refresh.ts`, its unit test, spec PF-REQ-06) and removed this
   PR's duplicate spec changelog file `2026-12-18-pr-1722-next-session-series-only.md` and lesson
   `pilot-refresh-choices-ignore-rows-the-refresh-writes` (its rule contradicts the approach that landed; #1726 adds
   lesson `refresh-plan-counts-its-own-new-rows`). The PR's diff against `main` no longer touches the pilot refresh.
   The earlier run log `2026-12-18-pr-1722-ci-pilot-refresh-next-session.md` stays as history.

## Decisions

- `main`'s fix wins: it is the reviewed fix for the bug's own issue (#1724), and the pilot refresh is outside #1699's
  scope; this PR carried its fix only to get its own CI green.

## Commands and results

- `yarn verify` on the merged tree: `[verify] all 27 step(s) passed`.
- `yarn test:integration:vereino --filter TEST-PL08` (Friday 2026-12-18, the anchor that failed before #1726): `1 passed (2.1m)`.
- `yarn test:integration:vereino --filter TEST-PD13` (this PR's own test, after the merge): `1 passed (2.1m)`.
- `yarn guard`: no blocking findings (one warning: `AGENTS.md` changed, by the PR itself).

## Open problems / next steps

- The train retries the PR after the push; QA (`qa`) was already given on `0c7439791`, and this push changes nothing
  in the PR's own feature.
