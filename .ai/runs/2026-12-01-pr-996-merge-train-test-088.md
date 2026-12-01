# Run: PR #996 merge-train failure (TEST-088 read a log line as the run)

- **Trigger:** cezar run 97867f8b (workflow `vereino-pr`): PR #996 carries `merge-train-failed`; find the failing check or batch step and fix it.
- **PR:** #996 (issue #993, pilot register phase 1). **Branch:** `feat/issue-993-pilot-register-start-capture`, worked on a detached HEAD and pushed with `git push origin HEAD:feat/issue-993-pilot-register-start-capture`.
- **Date:** 2026-12-01.

## Steps

1. Duplicate guard: no other queued or running run for #996.
2. `merge-train/verdict` on head `e6346d75` = failure, "broke a batch on its own". The train's single-PR batch #996 ran CI run 46631387687 on `merge-train/batch`.
3. Failed jobs: `integration (shard 6/8)` (step `Run yarn test:integration:vereino --shard 6/8`) and the aggregate `integration`. Every other job passed.
4. Shard 6 log: one test failed, on both attempts: `TEST-088 the nightly invariant check alerts on a drifted charge or a numbering gap and changes no row`.
   - Attempt 1, line 188: `expect(otherRun.run).toMatchObject({ counts: … , drift: false })` received `{"component":"verify-invariants","msg":"Payments invariants verified","signal":"vereino.ops.payments.invariants.verified",…}`.
   - Retry #1, line 174: `expect(driftRun.run.drift).toBe(true)` received `undefined`.
5. Cause: `verify()` in the spec runs `yarn mercato payments run-job --job verify-invariants` and parses the last stdout line starting with `{`. The platform logger (pino, asynchronous sonic-boom on fd 1) can write the command's own "Payments invariants verified" record after the command's synchronous `process.stdout.write` of the result. This is the race of lesson `cli-json-result-line-is-not-the-last-json-line` (TEST-M06, PR #829); the shared `mercato()` helper was fixed then, but TEST-088 spawns the CLI itself and kept `env: process.env`. The race is old; this PR adds a module, which shifts timing, but changes nothing in payments.
6. Earlier `merge-train/batch` failures (runs 46528058030, 46528980083) failed TEST-C14 (club-zone midnight, fixed by #990), not TEST-088.
7. Merged `origin/main`: already up to date.
8. Fix: TEST-088 runs the CLI with `OM_LOG_DESTINATION=stderr`, so stdout carries only the result. The alert lines are still read from stdout and stderr. No assertion changed.
9. Lesson updated with this occurrence and the multi-line `spawnSync(` search hint.

## Files changed

- `packages/app/.ai/qa/tests/payments/TEST-088-payments-invariants.spec.ts`
- `.ai/lessons/cli-json-result-line-is-not-the-last-json-line.md`
- `.ai/runs/2026-12-01-pr-996-merge-train-test-088.md` (this log)

## Commands and results

See the PR comment of this run for the final local results (integration TEST-088, `yarn lessons:check`, `yarn guard`).

## Open problems / next steps

- `club_core/TEST-M01-create-club.spec.ts` still spawns `yarn mercato` with `env: process.env` and reads the last `{` line, so it has the same latent race (TEST-M07 and TEST-M11 pick the line by its key). Outside this PR; suggested as a follow-up.
- The train re-batches the PR after the new commit.
