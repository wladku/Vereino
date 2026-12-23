# Run log — issue #1940: TEST-LF14 matches /600/ against random ids

- **Goal / trigger:** cezar run (`om-auto-fix-issue`, issue labeled `cezar`) for #1940: `TEST-LF14-transport-tab` failed
  once in CI (PR #1937, run 51380553242) because `not.toMatch(/600|Parking|Brama/)` ran over the whole JSON body and a
  random session id (`6002daa2-…`) contains `600`.
- **Branch:** `test/issue-1940-lifts-json-regex`. Route: `testing` + `debugging` (test-only fix, `direct`, no spec).

## Steps

1. Duplicate guard: no other queued/running run for #1940. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Root cause: the assertion matched a bare `600` (the prefix of both guardians' phones `+48 600 …`) anywhere in the
   serialised body, ids included.
3. Fix: a `HIDDEN_DETAILS` regex that matches the hidden values themselves: both phones (`+48 600 300 400`,
   `+48 600 100 200`, with or without spaces or `+`) and the pickup places (`Parking`, `Brama`). A UUID is hex without
   spaces or `+`, and the full 11-digit phone cannot appear in one by chance in practice.
4. Checked the other lifts tests: TEST-LF06 and TEST-LF12 match `/\+48|600 /` — the space keeps ids out, no change.
   Line 203 of TEST-LF14 (`not.toContainText('600')`) reads visible text, which carries no ids.

## Decisions

- Kept the check on the whole body (not on chosen fields) so a new field that leaks a phone still fails the test.

## Files changed

- `packages/app/.ai/qa/tests/lifts/TEST-LF14-transport-tab.spec.ts`
- `.ai/runs/2026-12-23-issue-1940-lifts-json-regex.md`

## Commands and results

- Regex sanity check (node): matches `+48 600 300 400` and `+48600100200`, not `6002daa2-654d-4aa0-b616-c7ecb8868b1d`.
- `yarn test:integration:vereino --filter TEST-LF14`: `1 passed (2.6m)`.
- `yarn verify`: all 28 steps passed.

## Open problems / next steps

- None beyond review and merge by the train.
