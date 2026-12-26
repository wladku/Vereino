# Run log — issue #1968: the second factor's refusals get integration tests

- **Trigger:** cezar `vereino-issue` run `29aed546-e382-445c-a24b-571209cbdf81` on the `cezar` label of #1968 (owner
  issue, from the test coverage review #1960).
- **Skill:** `om-auto-fix-issue` with the repo-local override. Route: `testing` (test only, `direct`, no spec).
- **Branch:** `test/issue-1968-second-factor-refusals`.

## Goal

Prove in an integration test the parts of AC-2F01, AC-2F04 and AC-2F05 of the staff second factor spec
(`.ai/specs/implemented/2026-11-26-vereino-staff-second-factor.md`) that only unit tests or nothing covered.

## Steps

1. Duplicate guard: no other queued/running run for #1968. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Read `foundation/services/second-factor/{gate,challenge,complete}.ts`, the reset command, TEST-2F01/2F03/2F05 and
   TEST-S06, the platform `jsonfile` cache strategy, the cache service's key hashing and `sendEmail`'s test capture.
3. Wrote `packages/app/.ai/qa/tests/foundation/second-factor/ISSUE-1968-second-factor-refusals.spec.ts`.
4. `yarn test:integration:vereino --filter ISSUE-1968`: 2 passed (3.9 min) on the first run.
5. `yarn guard`: no blocking findings. `yarn verify` failed at `lint` with three errors in the new file
   (`restrict-template-expressions`, `no-unnecessary-type-assertion`, `require-await`); fixed them, `yarn verify --from
   lint`: all 23 steps passed.
6. Integration test again after the lint fix: 2 passed (2.6 min).

## Decisions

- **Fault seam = TEST-S06's:** a second app process (`startClubDomainApp`) on the same build and database, with
  `CACHE_STRATEGY=jsonfile` on a file the test owns and `OM_TEST_EMAIL_CAPTURE_PATH` on its own file. No product code.
  - The store fails by making the JSON file read-only: reads still answer, every write throws (EACCES). A missing or
    unreadable file would not do: the `jsonfile` strategy turns read errors into misses (401 expired, not 503).
  - The mail sender fails by making the capture file read-only: the platform `sendEmail` appends to it under
    `OM_TEST_MODE` and throws.
  - `verify`'s 503 is reached with a wrong code (its write of the attempt count fails). The right code under a
    read-only store is not tried: deleting a used marker is reported, never thrown, by design.
  - The advisory lock has no fault seam; it is left out (the issue asks for the store or the mail sender).
- **Time without waiting:** the test ages the challenge marker in the JSON file (`expiresAt`, `lastSentAt`) instead of
  waiting 10 minutes or three resend spacings. The key is the cache service's `tenant:…:key:k:<sha256(key)>` with the
  module's `foundation:second-factor:<sha256(challengeId)>`; the challenge id is the `vereino_2f` claim of the token.
- **Second-app calls use absolute URLs:** the shared `postLogin` / `postVerify` prefix `BASE_URL` (the shared app).
- The reset's note is read from `context` of `GET /api/audit_logs/audit-logs/actions` (the column is encrypted at rest).

## Files

- `packages/app/.ai/qa/tests/foundation/second-factor/ISSUE-1968-second-factor-refusals.spec.ts` (new)
- `.ai/runs/2026-12-25-issue-1968-second-factor-refusals.md` (this log)

## Results

- `yarn test:integration:vereino --filter ISSUE-1968`: `2 passed (3.9m)`, and after the lint fix `2 passed (2.6m)`.
- `yarn guard`: no blocking findings. `yarn verify`: lint failed first (fixed), then `--from lint`: all 23 steps passed.
- No defect found: every refusal answered as the spec says.

## Open problems / next steps

- None.
