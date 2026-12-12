# Run: PR #1478 — integration shard 2/3 failed before any test (Docker Hub)

- **Trigger:** cezar `vereino-pr` run `70123055-0c91-4518-93ff-ccd2133ec4b6` (om-auto-fix-pr 1478): required check `integration (shard 2/3)` failed on head `d18b1f795`.
- **Issue / PR / branch:** #1474 / #1478 / `fix/issue-1474-facilities-iso-dates-display` (detached HEAD, pushed with `git push origin HEAD:<branch>`).

## Steps

1. Duplicate guard: no other queued or running run for 1478. Not a fork head. Claimed the PR (assignee, `in-progress`, claim comment).
2. Read the failed job log of run 48838602117: `(HTTP code 500) server error - error from registry: failed to resolve reference "docker.io/testcontainers/ryuk@sha256:…": failed to authorize: failed to fetch oauth token` — Docker Hub refused the ryuk image pull before PostgreSQL started; no test ran. Classification: infra. Shards 1 and 3 passed.
3. `origin/main` (`74d189d82`) is already an ancestor of the PR head; nothing to merge.
4. Reviewed the code diff: the three screens and `RentedHoursReport` use the `lib/display-format.ts` helpers (`formatRentalInstant`, `formatRentalSlot`, `formatCalendarDate`) with signatures that match; no older test asserts the ISO text of `rented-hours-period`, `owner-report-period` or `billing-list-series`. No findings.
5. Reran the failed jobs, then pushed this log, which starts a fresh full CI run on the new head (the rerun on the old head was cancelled).

## Commands and results

- `yarn test:integration:vereino --filter TEST-SR08`: `1 passed (1.8m)`.
- `yarn test:integration:vereino --filter TEST-025`: `1 passed (1.6m)`.
- `yarn test:integration:vereino --filter E08-S02`: `1 passed (1.7m)`.

## Open problems / next steps

- Watch the new CI run; a red shard with a real test failure needs a fix on this branch. `needs-qa` stays until a QA reviewer signs off.
