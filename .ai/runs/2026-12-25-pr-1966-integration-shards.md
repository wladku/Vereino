# Run: PR #1966 — integration shards 1/12 and 2/12 failed (merge-train-failed)

- **Trigger:** cezar `vereino-pr` run (task `cb4e5761`), `om-auto-fix-pr 1966`; PR labelled `merge-train-failed`.
- **Issue / PR / branch:** #1949 / #1966 / `feat/issue-1949-module-thread-scope-link` (worked on a detached HEAD, pushed with `git push origin HEAD:feat/issue-1949-module-thread-scope-link`).

## Steps

1. Duplicate guard: no earlier queued or running run for PR 1966. Claimed the PR (assignee, `in-progress`, 🤖 comment).
2. `main` merge: the branch was already up to date with `origin/main` (0 commits behind), so nothing to merge.
3. Read the failed jobs of run 51759850011:
   - shard 1/12: `ISSUE-1949-module-thread-scope-link.spec.ts:104` `TypeError: undefined is not iterable` at `const [created, replied] = withLink.steps`, on both attempts.
   - shard 2/12: `TEST-R07-rentals-list-and-record.spec.ts:136` (row not visible), and on the retry `:212` with console error `Failed to load resource: net::ERR_NETWORK_CHANGED`. Facilities is untouched by this PR; the CI failure ledger (#410) already records TEST-R07 failing on PR #1933.
4. Ran ISSUE-1949 locally on the unchanged head: passed (34.2 s). The CI failure depends on timing.
5. Root cause: the spec parsed stdout's **last** line if it started with `{`. The probe's new `drain: true` runs the dispatch worker, which logs, and pino's asynchronous stdout stream can flush a JSON log record after the probe's result line. The spec then parsed a log record, which has no `steps`. This is the failure the lesson `messaging-probe-result-is-not-always-the-last-line` describes.
6. Fix: the probe prints `PROBE_RESULT <json>`. Both specs of the probe (ISSUE-1860, ISSUE-1949) parse the last line that carries the marker. No assertion was changed.
7. Updated the lesson `messaging-probe-result-is-not-always-the-last-line` (update paragraph for #1966).

## Files changed

- `packages/app/.ai/qa/tests/communication/thread-scope-probe/probe.mjs`
- `packages/app/.ai/qa/tests/communication/ISSUE-1860-module-thread-scopes.spec.ts`
- `packages/app/.ai/qa/tests/communication/ISSUE-1949-module-thread-scope-link.spec.ts`
- `.ai/lessons/messaging-probe-result-is-not-always-the-last-line.md`
- this run log

## Commands and results

- `yarn test:integration:vereino --filter ISSUE-1949` (before the fix): 1 passed (34.2 s).
- `yarn lessons:check`: valid.

## Results after the fix

- `yarn test:integration:vereino --filter ISSUE-1949`: 1 passed (28.2 s).
- `yarn test:integration:vereino --filter ISSUE-1860`: 2 passed (communication 29.8 s, payments collector seams 45.1 s).
- `yarn test:integration:vereino --filter TEST-R07` (unchanged, to confirm the shard 2/12 failure is not this PR's): 1 passed (35.6 s).

## Open problems / next steps

- The same mistake (parsing a spawned process's stdout by line position) has now been corrected three times: the messaging probe (#432), the CLI helpers (#632, #829, #996) and this probe. Per AGENTS.md ("the same mistake corrected twice … promote it to a rule"), the owner may want to promote it to an AGENTS.md rule; this run reports it as a suggestion and does not edit AGENTS.md.
