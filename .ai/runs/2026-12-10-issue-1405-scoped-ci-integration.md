# Run: scoped integration tests on PRs (#1405)

- **Trigger**: cezar `vereino-issue` run, label `cezar` on #1405 (owner-filed, 2026-12-10). Run id `86137103-ef20-4d5d-beb3-978b89d0b558`.
- **Issue**: #1405 · **Branch**: `ci/issue-1405-scoped-integration-tests` (renamed from the cezar task branch).
- **Spec**: none (CI change; the issue is the specification, `direct` route).

## Goal

PR CI runs only the integration specs of the modules a PR affects (changed modules and their dependents, from the code) plus a smoke set, on fewer shards; the full suite on every `push` (`main`, `merge-train/**`), with `ci-full`, and for shared paths. The batch stays the safety net. Measure before and after.

## Steps

1. Duplicate guard: no other queued or running run for #1405. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Read `ci.yml`, `scripts/ci-changes.mjs`, `merge-train.mjs` / `merge-train-plan.mjs`, `vereino-shard-plan.mjs`, the Playwright config. Safety analysis: the batch train merges only through `mergeBatch` after `judgeBatch` saw the required checks green on the batch head, a `push` to `merge-train/batch`, which always runs the full suite. The one-PR train (`MERGE_TRAIN_BATCH_SIZE` unset or 1) merges on the PR's own checks, so scoping must be off then: the script reads the variable and runs the full suite below 2.
3. Prototyped the module graph and measured it on the real tree (see Decisions). Wrote `scripts/ci-scope.mjs` (graph, fail-open rules, smoke set, shard sizing, GitHub outputs) and its unit tests with a fixture repository (module, dependent, seam, catalogue, shared module, lockfile, CI, empty diff, push, batch size 1, `ci-full`, docs-only, test-only, every-shard fallback, `ci.yml` wiring). 100 % line/branch/function coverage.
4. `vereino-shard-plan.mjs`: `SPECS_ENV` (`VEREINO_SPECS`) and `parseSpecs`; `shardTestMatch` narrows to the scoped specs before the duration plan. Playwright config passes it.
5. `ci.yml`: `changes` runs `ci-scope.mjs` (labels read live with `gh pr view`, unreadable labels count as `ci-full`; `vars.MERGE_TRAIN_BATCH_SIZE`), outputs `full`, `specs`, `shards`; the shard matrix is `fromJSON(needs.changes.outputs.shards)`; the shard run gets `VEREINO_SPECS`. Required checks unchanged.
6. SDLC.md "Validation gate": the scoped rule, the fail-open list, the override and the safety net. Created the `ci-full` label.
7. Measured the baseline from the Actions API and projected the rules over the PRs merged 2026-12-07..10.

## Decisions

- **Dependents rule as the issue asks (transitive), with the depth as one constant** (`DEPENDENTS_DEPTH = Infinity`). On the real tree the transitive closure of every tested module except `web_push` is all 16 tested modules, so the issue's own rule saves little. Per the issue ("If that cannot be done reliably, stop and propose an alternative on the PR") the alternatives go to the owner on the PR with numbers; switching is a one-line change.
- **Graph edges** from code only: imports (incl. directory imports such as `'../../club_core'`), DI names registered in a module's `di.ts`, literals with a module's prefix (`<m>.`/`<m>:`) that are no catalogue key or feature of it, `/api/<m>/` and `/backend/<m>` routes, and the seam edge (a token `<a>.…` registered by `b` makes `a` use `b`). Comments are stripped first (prose in comments inflated the first prototype).
- **Fail open**: `foundation`; a module's `migrations/`, `acl.ts`, `setup.ts`; a module's `i18n/` only when another module's code uses its keys (the issue's "catalogues used across modules"; a module-private catalogue scopes like code and adds the specs that read its texts); a module without integration tests; a test-tree file no spec imports (inventories, probes, `playwright.config.ts`); every path outside modules and tests (`packages/core|db|ui`, `package.json`, `yarn.lock`, `.github/`, `scripts/`, the app shell, config); an empty diff; a scope that needs all 9 shards. Unit-test files (`__tests__/`) are left out of the integration scope (the gate runs them).
- **Smoke set**: `ENG-TEST-05` (API sign-in), `ENG-TEST-16` (login page), `TEST-F11` (member shell switchers), `TEST-GA02` (club switch), `ISSUE-628` (isolation probe), `ISSUE-629-retire-club-schedules` (the only test that notices a new club job key, AGENTS.md), and the three journeys; about 10 min.
- **Shards**: one per 20 min of recorded test time (unknown specs 1 min), 1 to 9.
- **Labels read live**, not from the event payload: a rerun after adding `ci-full` sees it. No `labeled` trigger: the train's label changes would restart CI.
- **Docs-only `gate` stays in full**: its unit tests read documentation (`vereino-ops-signal.test.mjs` reads `docs/ops/monitoring.md`, `check-lessons`, the harness), so a docs subset would weaken a required check.
- Other heavy PR jobs (`image-smoke`, `vps-smoke`, `enterprise-overlay`, `perf`) are untouched: outside the issue's change list; proposed to the owner as the bigger lever.

## Measurements

Baseline, CI runs created 2026-12-08..09 (completed, not cancelled; Actions API):

| | runs | job minutes per run | heavy jobs per run | shard minutes per run |
|---|---|---|---|---|
| PR (`pull_request`) | 104 | 236.1 | 8.6 | 197 |
| batch (`merge-train/**`) | 21 | 357.1 | — | — |
| `main` | 36 | 376.7 | — | — |

Batch queue wait (run created → last shard started): median 62.3 min, max 221 min.

Projection over the 66 PRs merged 2026-12-07..10 (5 docs-only, 61 code):

| rule | scoped code PRs | avg shards per code PR |
|---|---|---|
| transitive dependents (shipped) | 5 | 8.4 |
| one step of dependents (`DEPENDENTS_DEPTH = 1`) | 12 | 8.1 |
| changed modules only (`0`) | 20 | 6.8 |

The "after" numbers over 2 days can only be taken once this is on `main`.

## Files changed

`scripts/ci-scope.mjs` (new), `packages/app/scripts/__tests__/ci-scope.test.mjs` (new), `packages/app/scripts/vereino-shard-plan.mjs`, `packages/app/scripts/__tests__/vereino-shard-plan.test.mjs`, `packages/app/.ai/qa/tests/playwright.config.ts`, `.github/workflows/ci.yml`, `SDLC.md`, `.ai/lessons/module-dependents-closure-is-the-whole-app.md`, this log.

## Commands and results

- `node --test --experimental-test-coverage … ci-scope.test.mjs vereino-shard-plan.test.mjs ci-changes.test.mjs`: 55 pass, 0 fail; `ci-scope.mjs` and `vereino-shard-plan.mjs` 100 % lines/branches/functions.
- `yarn verify`: all 27 steps passed (exit 0); `ci-scope.mjs` 100 % in `test:scripts`.
- `VEREINO_SPECS='[ENG-TEST-05, ENG-TEST-16]' yarn test:integration:vereino --shard 1/1`: "Running 2 tests using 1 worker … 2 passed" (the scoped list reaches Playwright).

## Open problems / next steps

- Owner decision on the PR: keep the transitive rule, or switch `DEPENDENTS_DEPTH` to 1 or 0, and whether to move `image-smoke`, `vps-smoke`, `enterprise-overlay` and `perf` off PRs (they run on every batch).
- After merge: measure 2 days of PR minutes, heavy jobs per PR and batch queue wait; post on #1044.
