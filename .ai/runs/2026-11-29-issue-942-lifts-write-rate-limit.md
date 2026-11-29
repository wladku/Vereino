# Run: per-user rate limit on parent lifts writes (#942)

- **Trigger:** Cezar run (`om-auto-fix-issue`), issue #942 labelled `cezar` by the owner, 2026-11-29.
- **Issue:** #942, follow-up of #922 (PR #926); epic #918.
- **Spec:** `.ai/specs/implemented/2026-11-28-vereino-parent-lifts.md`, *Security → Abuse and failure modes* ("rate limit
  per user on writes").
- **Branch:** `feat/issue-942-lifts-write-rate-limit`.

## Steps

1. Claimed the issue (assignee, `in-progress`, `🤖` claim comment naming the worktree and branch).
2. Looked at the existing limiters. The route `metadata.rateLimit` of the API dispatcher counts per client address, not
   per user, so it does not fit. The per-subject layers of foundation (`enforceSessionlessLimits`, exported from
   `@/modules/foundation`) count a key that the route chooses. They resolve the platform `rateLimiterService` (failing
   open) and honour the integration opt-in `x-om-test-rate-limit: on`. People's departure-request limit follows the
   same pattern with its own module-local copy.
3. Added `lifts/lib/write-limits.ts`: 30 writes a minute per tenant and user (`lifts_write_user`), the standard Vereino
   write limit (`TOKEN_WRITE_LIMIT`), with unit tests.
4. Added `limitLiftsWrite` to `lifts/api/shared.ts`. `runCommand` calls it, so it covers every write route that runs a
   command (offers create/update/withdraw; requests create/send/accept/decline/propose/accept-proposal/decline-proposal/
   confirm/withdraw/end). The notice acknowledgement route calls it too. Over the limit, the route answers
   429 `lifts_rate_limited` (new code in `lib/error-codes.ts`, thrown through `liftsErrors`) with `Retry-After`,
   `X-RateLimit-*`, `retryAfterSeconds` and the en/pl message. The OpenAPI documents of these routes list the 429.
5. Added the integration test TEST-LF16.

## Decisions

- The limit is counted before the command runs, so refused writes count too. Spam made of invalid writes is spam
  all the same.
- The limit fails open, like the platform limiter and people's limits. A degraded store does not stop parents from
  arranging lifts.
- Reads are not counted. The club-wide request budget (DD-M10) still covers them.
- No migration, no dependency, no new route (the isolation inventory is unchanged). The contract change is additive:
  a new 429 answer and a new error code.

## Files changed

- `packages/app/src/modules/lifts/lib/write-limits.ts` and `lib/__tests__/write-limits.test.ts`
- `packages/app/src/modules/lifts/lib/error-codes.ts`, `lib/__tests__/rules.test.ts` (allow status 429)
- `packages/app/src/modules/lifts/api/shared.ts`, `api/notice/route.ts`
- `packages/app/src/modules/lifts/i18n/{en,pl}.json`
- `packages/app/.ai/qa/tests/lifts/TEST-LF16-write-rate-limit.spec.ts`
- `.ai/specs/changelog/2026-11-28-vereino-parent-lifts/2026-11-29-issue-942-write-rate-limit.md`

## Commands and results

- First `yarn test:integration:vereino --filter TEST-LF16`: the build failed, verbatim:
  `src/modules/lifts/lib/__tests__/write-limits.test.ts(3,1): error TS2593: Cannot find name 'describe'.` Fixed by
  importing `describe, expect, it` from `@jest/globals`, as the other lifts tests do.
- `yarn test:integration:vereino --filter TEST-LF16`: 1 passed (1.2m).
- First `yarn verify`: failed at `format:check`, verbatim: `packages/app/src/modules/lifts/api/shared.ts is not
  formatted`. Fixed with prettier.
- `yarn verify --from format:check`: failed at `test`, verbatim: `lifts declarations › declares every error code with a
  lifts message key — Expected value: 429, Received array: [403, 404, 409, 422]`. The declaration test now allows 429.
- `yarn verify --from test`: test, test:scripts and build passed.
- Final full `yarn verify`: all 24 steps passed.
- `yarn guard`: no blocking findings.

## Open problems / next steps

- None. Phase 3 of the lifts spec stays out of scope.
