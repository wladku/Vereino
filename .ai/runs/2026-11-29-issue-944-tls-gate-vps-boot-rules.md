# Run: #944 — VPS spec phase 1, the TLS gate and the VPS boot rules

- **Trigger:** cezar `vereino-issue` run `1249bf80-8049-43a0-9878-7a420526170a` on the `issue.labeled` event of #944 (owner-authored, label `cezar`).
- **Spec:** `.ai/specs/2026-11-29-vereino-own-vps.md`, *Phase 1* (Ready for implementation; Q-H05 approved by the owner 2026-11-29 on #937).
- **Branch:** `feat/issue-944-tls-gate-vps-boot-rules`. Epic #934.

## Steps

1. Duplicate guard: no earlier queued/running run for #944. Claimed the issue (assignee, `in-progress`, 🤖 comment naming the run, worktree and branch).
2. Boot rule DD-H08 in `packages/app/scripts/vereino-boot-env.mjs`: `onDeployedHost` (Railway or `VEREINO_ENVIRONMENT`) replaces the Railway-only check for the four refusals and the proxy-depth warning; a value other than `staging`/`production` is refused. Unit tests run every deployed-host case for both Railway and a VPS, plus "neither set → none fire".
3. TLS gate: pure logic `club_core/lib/tls-ask.ts` (host parsing per BR-H1, constant-time secret compare, issuance windows and decision) with unit tests at 100 %; `clubCorePublicSite.isKnownHost` (the one new caller of the D-024/D-026 slug lookup); route `club_core/api/tls-ask/route.ts` with `metadata` and `openApi`; isolation inventory row (`exempt`, with the reason).
4. Integration test `TEST-H01-tls-ask.spec.ts`: a second app process (`VEREINO_CLUB_DOMAIN=clubs.test`, the secret, the opt-in test limiter); three clubs, one turned into a tombstone (`deleted_at`) the way `delete-club` leaves it; club A's slug renamed to reach 11 distinct new hosts cheaply.
5. Docs: `AGENTS.md` exception line (Q-H05), `.env.example`, `docs/ops/deploy.md` variables table, `BACKWARD_COMPATIBILITY.md` §7 (the route as a Caddy-facing surface) and §8 (the two variables, the boot rule), `club_core/README.md`, spec changelog file.

## Decisions

- **Weekly limit as 8 UTC calendar-day buckets.** The platform limiter (rate-limiter-flexible) has fixed windows only; a single 7-day fixed window would let up to 80 hosts through around its edge. The route sums today and the 7 days before it (one limiter key per day) against 40, so every rolling 168 hours stays within 40 (conservative). Recorded in the spec changelog file.
- **Every approved host counts**, the instance hosts too: Let's Encrypt counts them against the same registered domain. A host approved once is approved again without counting for 8 days (a limiter key per host).
- **Limiter through `sessionlessRateLimiter` of `@/modules/foundation`** (already public): the test opt-in limiter in integration runs, else the platform one (Redis on a deployed host, which the boot rule enforces). No per-client `metadata.rateLimit`: Caddy is the only caller, from one address.
- **503** for a failing club lookup, a failing limiter or a missing limiter (fail closed; Caddy treats it as no).
- **Ordering:** secret check, then host parsing, then the club lookup, then the limit — a refused or unauthenticated request never spends the budget.
- The 503 path is not covered by TEST-H01: making the database fail for one request of a running process is not possible without a test-only switch in production code; the path is a single `try`/`catch`.

## Commands and results

- `node --test --experimental-test-coverage … vereino-boot-env.test.mjs`: 34 pass, 100 % line/branch/function.
- `npx jest src/modules/club_core/lib/__tests__/tls-ask.test.ts --coverage`: 15 pass, `tls-ask.ts` 100 % on all four.
- `yarn generate`, `yarn typecheck`, `yarn typecheck:qa`, `yarn route-isolation:check` (303 routes, 0 problems), `format:check`, `secrets:check`, `contracts:check`, `spec-changelogs:check`, `qa-texts:check`, `i18n:check-hardcoded`: pass.
- `yarn test:integration:vereino --filter TEST-H01`, first run: failed at the last block — the test itself asked for club A's previous slug after the club had moved to the eleventh one (`Expected: 200, Received: 404`); every assertion before it (secret, refusals, BR-H1 approvals, the 429) passed. Fixed the assertion.
- Second run: `1 passed (1.3m)`.
- `yarn verify` first full run: failed at `lint` — `'clubB' is assigned a value but never used` in TEST-H01 (removed); then `secrets:check` — `tls-ask.test.ts:21 [secret-assignment]` for a literal secret value assigned to the TLS ask secret variable (the test env now comes from a `secretEnv(value)` helper). Final full `yarn verify`: `all 24 step(s) passed`.
- TEST-H01 rerun after the lint fix: see the PR body.
- `yarn guard`: no blocking findings; one warning (`AGENTS.md` changed: the Q-H05 exception line, owner-approved).
- Follow-up run `vereino-pr` `0f778344-b387-4aac-91fa-474f1c2b0f29` (PR #948, `merge-train-failed`): CI gate run 46282568518 failed at `secrets:check` on this log itself — line 31 quoted the test literal that had failed earlier (the log was written after the last local `yarn verify`). Reworded the line to describe the value; `main` was already merged at `92955d0e`. Lesson `secrets-check-sample-values-are-assembled` gained the repeat as evidence.

## Files changed

`AGENTS.md`, `BACKWARD_COMPATIBILITY.md`, `docs/ops/deploy.md`, `packages/app/.env.example`, `packages/app/scripts/vereino-boot-env.mjs`, `packages/app/scripts/__tests__/vereino-boot-env.test.mjs`, `packages/app/src/modules/club_core/{README.md, services/public-site.ts, lib/tls-ask.ts, lib/__tests__/tls-ask.test.ts, api/tls-ask/route.ts}`, `packages/app/.ai/qa/tests/club_core/TEST-H01-tls-ask.spec.ts`, `packages/app/.ai/qa/tests/_fixtures/isolation/inventory/club_core.json`, `.ai/specs/changelog/2026-11-29-vereino-own-vps/2026-11-29-issue-944-phase-1.md`, this log.

## Open problems / results

- The 503 path (failing lookup or limiter) has no integration test (see *Decisions*).
- The spec's status line stays `Ready for implementation`; the phase is recorded in its changelog file.
- Lesson candidate, not new: the secrets check flags a literal `VEREINO_*_SECRET: '<value>'` in unit tests too; pass test values through a variable.

## Next steps

- Phase 2 (E33-S03): the Compose stack and the Caddyfile that call this route (`header_up X-Vereino-Tls-Ask`, the public-site 404 and the header strip), `vps-smoke`.
