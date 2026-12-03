# Run: cap failed second-factor codes per account over 24 hours (#1055)

- **Trigger:** cezar run `04847069-bdf2-46ab-8070-e48dd8c57869` (`vereino-issue`), issue labelled `cezar` on 2026-12-02.
- **Issue:** #1055 (security report #1032, finding on PR #831 / #736). Owner decision 2026-12-02 on the issue: 10 failed codes per account in a rolling 24 hours; refuse further challenges until the window rolls over; e-mail the user; the club administrator sees it in the account's audit; unit and integration tests; record DD-2F05 in the spec.
- **Spec:** `.ai/specs/implemented/2026-11-26-vereino-staff-second-factor.md` (DD-2F05, new Q-2F06, TEST-2F05); changelog `.ai/specs/changelog/2026-11-26-vereino-staff-second-factor/2026-12-02-issue-1055-failed-code-cap.md`.
- **Branch:** `fix/issue-1055-second-factor-daily-cap`.

## Steps

1. Duplicate guard: no other queued/running run for #1055. Claimed the issue (assignee, `in-progress`, `🤖` claim comment).
2. Read the second-factor gate (`services/second-factor/gate.ts`), completion (`complete.ts`), store (`challenge.ts`) and rules (`lib/second-factor.ts`).
3. Pure rules in `lib/second-factor.ts`: `FAILED_CODE_LIMIT` (10), `FAILED_CODE_WINDOW_MS` (24 h), `failedCodesKey`, `failedCodesLockKey`, `recentFailures`, `failureCap`, `afterFailedCode`, `failureCapApplies`; unit tests at 100 %.
4. Store in `challenge.ts`: the advisory lock generalised (`withAdvisoryLock`, `withChallengeLock` unchanged for callers), `readFailures`, `recordFailedCode` (per-account lock), `noteFailuresLimited` (fingerprint, notice e-mail, action-log entry with parent `auth.user`).
5. Gate refuses a challenge for a capped account (429 `second_factor_failures_limited`, `retryAt`, `Retry-After`, platform session deleted); `verify`/`resend` end a live challenge of a capped account; a wrong code is counted and the tenth ends the challenge, e-mails the person and writes the audit entry once.
6. Error code, en/pl texts, the second-factor page shows the sentence, OpenAPI of `verify`/`resend`.
7. Integration test TEST-2F05; fixtures `postVerify` takes headers, `capturedSubjects` exported.

## Decisions

- **Storage: the platform cache, not a table.** The challenge markers already live there (DD-2F04); a table would need a migration (Ask First) for a counter that only matters for 24 hours. A list of failure times (at most 10) gives a truly rolling window; the platform rate limiter has fixed windows only.
- **Fail closed:** a cache or lock failure while reading or counting answers 503 `second_factor_unavailable`, like the challenge store.
- **The cap wins over the per-challenge lock:** the tenth wrong code answers 429 `second_factor_failures_limited` even when it is also the fifth of its challenge, so the page tells the person what happens next.
- **A successful code does not clear the count:** the owner's decision counts failures in the window, nothing more.
- **Integration opt-in:** in an integration run with `OM_TEST_AUTH_RATE_LIMIT_MODE=opt-in` only requests with `x-om-test-rate-limit: on` count, like the platform's auth limits and the hourly challenge cap. Reason: the suite's parallel super-admin sign-ins try each other's e-mailed codes (`completeSecondFactor`), so the shared super-admin would reach 10 wrong codes in one run. Production and the image smoke (no opt-in) always count.
- **One connection per lock (lesson `no-second-pooled-connection-inside-a-write-transaction`):** the first draft counted the wrong code in its own forked transaction while the challenge lock's transaction held a connection. Now `withChallengeLock` hands its transaction to the work, the per-account advisory lock is taken on it (always after the challenge lock, so no lock-order deadlock), and the notice e-mail and audit entry run after the lock's transaction ends. The first integration run was stopped and restarted on the corrected code.
- **Audit:** an action-log entry (`foundation.second_factor.failures_limited`, resource `foundation.second_factor`, parent `auth.user` = the user id), so the account's version history (`/backend/users/[id]/edit`, `includeRelated`) lists it. No new event id (not required by the decision).

## Files

- `packages/app/src/modules/foundation/lib/second-factor.ts`, `lib/__tests__/second-factor.test.ts`
- `packages/app/src/modules/foundation/lib/error-codes.ts`, `lib/__tests__/error-codes.test.ts`
- `packages/app/src/modules/foundation/services/second-factor/{challenge,complete,gate}.ts`
- `packages/app/src/modules/foundation/components/SecondFactorForm.tsx`
- `packages/app/src/modules/foundation/api/second-factor/{verify,resend}/route.ts` (OpenAPI only)
- `packages/app/src/modules/foundation/i18n/{en,pl}.json`
- `packages/app/.ai/qa/tests/foundation/second-factor/TEST-2F05-failed-code-cap.spec.ts`, `packages/app/.ai/qa/tests/_fixtures/auth.ts`
- spec, spec changelog, lesson `.ai/lessons/per-account-auth-caps-follow-the-test-opt-in.md`, this log

## Commands and results

- `yarn workspace @vereino/app jest src/modules/foundation/lib/__tests__/second-factor.test.ts src/modules/foundation/lib/__tests__/error-codes.test.ts` — 25 passed; `lib/second-factor.ts` 100 % lines/branches/functions.
- `yarn generate`, `yarn typecheck` — clean.
- `yarn test:integration:vereino --filter TEST-2F05`, first run: failed at `expect(late.body?.code).toBe('second_factor_failures_limited')` — `Received: undefined`. The opt-in header also turns on the verify route's own per-client limit (10 a minute) and the test sends 14 counted verify calls. Fix: the test waits out that limit's 429 (no `code`) and sends again.
- Second run: failed at the audit read — `expect(received).toHaveLength(expected) Expected length: 1 Received length: 0`. The entry has no actor, and the fixture's administrator role holds only `audit_logs.view_self`. Fix: the test gives that role `audit_logs.view_tenant`, as ISSUE-139 and E02-S02 do. A real club administrator holds the platform `admin` role with `audit_logs.*`.
- Third run: `1 passed (2.4m)`.
- `yarn test:integration:vereino --filter TEST-2F01`: `1 passed (1.3m)`; `--filter TEST-2F02`: `1 passed (1.3m)`.
- `yarn verify`: failed at `format:check` (`TEST-2F05-failed-code-cap.spec.ts is not formatted`); after `prettier --write`, `yarn verify --from format:check`: `all 19 step(s) passed` (the steps before it passed in the first run).
- `yarn guard`: no blocking findings.

## Open problems / next steps

- An administrator cannot lift the cap early (the second-factor reset does not clear the count); suggest a follow-up if the owner wants it.
