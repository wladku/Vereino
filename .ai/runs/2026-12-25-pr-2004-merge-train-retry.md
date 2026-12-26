# Run: PR #2004 after the merge train marked its required check failed (#1985)

- **Trigger:** cezar `vereino-pr` run; PR #2004 carries `merge-train-failed` (train comment 2026-12-25 12:56: "a required check failed on this up-to-date head"; required check `integration`).
- **Issue / PR / branch:** #1985 / #2004 / `fix/issue-1985-invite-families-no-email` (worked on a detached HEAD at `9e66e05a0`, pushed with `git push origin HEAD:<branch>`).

## Steps

1. Duplicate guard: no other queued or running run for #2004/#1985.
2. Read the checks of head `9e66e05a0`, CI run 51786406827. Attempt 1: all twelve `integration (shard n/12)` jobs `cancelled`, the aggregate `integration` job `failure` with the log line "The run was canceled by @wladku." (12:55, while the shards were still building). No test failed; the run was cancelled by hand. Attempt 2 of the same run was started at 13:05.
3. `origin/main` (`7eee7848f`) is the PR's merge base, so there was nothing to merge.
4. Read the PR diff again (panel notice reason, `panelEmptyReason`/`firstDataTab` with unit tests, catalogues, ISSUE-1985 and TEST-FI04 specs): no finding.
5. Ran the integration tests the PR adds or edits locally (below), then committed this log and pushed it so the train sees a new head.

## Decisions

- No code change: the failure is the manual cancel, not the PR. Never rerun or set the train's statuses by hand.
- The log is committed (AGENTS.md: a run that changes nothing still commits its log); the push restarts CI on the new head, which the train needs anyway.

## Commands and results

- `yarn test:integration:vereino --filter ISSUE-1985`: `1 passed (3.2m)`.
- `yarn test:integration:vereino --filter TEST-FI04`: `2 passed (3.8m)` (the id also matches `activities/TEST-FI04-fixture-import-phone-ui.spec.ts`, which existed before this PR).

## Open problems / next steps

- The merge train picks the PR up again once CI is green on the new head; `needs-qa` stays for a QA reviewer.
