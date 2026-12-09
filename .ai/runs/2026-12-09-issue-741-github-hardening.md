# Run: #741 — GitHub hardening recorded: ruleset blocks, CodeQL, Dependabot and CodeQL alert triage, ENG-TEST-02

- **Trigger:** cezar run `174db0d4` (`om-auto-fix-issue 741`), issue labelled `cezar`, 2026-12-09.
- **Issue:** #741 (epic #734, E25-S07). **Spec:** `.ai/specs/2026-10-21-engineering-standards-and-patterns.md` (S1.1, S14.3, ENG-TEST-02). **Branch:** `docs/issue-741-github-hardening`.
- **Goal:** the owner applied the settings on 2026-12-09 (issue comment: ruleset 26707580 got **Block force pushes** and **Restrict deletions**; CodeQL default setup configured; dependency graph on). Left for this run: tick `docs/ops/github-settings.md` sections 2 and 4 with the check date, record ENG-TEST-02 again, and leave no open Dependabot alert without a fix PR or a dismissal reason and no open CodeQL alert at high or critical.

## Steps

1. Duplicate guard: no other queued or running run for 741. Claimed #741 (assignee, `in-progress`, `🤖` claim comment naming this worktree and branch).
2. Read the live ruleset, the rules in force on `main`, the dependency graph and the CodeQL default setup as the administrator.
3. Dependabot: 2 open alerts, both `tar` 7.5.24 (high). Traced and tried a lockfile refresh; it cannot land today (decision below), so dismissed both with a written reason.
4. ENG-TEST-02: opened throwaway probe PR #1364 (one commit off `main` adding `packages/core/src/eng-test-02-probe.ts` with a type error), labelled `do-not-merge`, read its merge state once `gate` was red, cancelled its CI run, closed it unmerged and deleted its branch. No merge was attempted.
5. CodeQL: waited for the first analysis (run 48369435806, success). `actions`: 0 results; `javascript-typescript`: 6 alerts, all `high` security severity, all in dev/test tooling; dismissed each with a written reason.
6. Docs: ticked section 2 (restrict deletions, block force pushes, status checks) and section 4 (dependency graph, CodeQL) with the check date, rewrote the section 2 live-state paragraph, updated section 8 for the batch-train ruleset and the `do-not-merge` label; corrected the lesson `ruleset-check-reads-merge-state-not-a-merge-attempt`.

## ENG-TEST-02 evidence (2026-12-09)

`gh api repos/wladku/Vereino/rulesets/26707580` (read as `wladku`, permission `admin`):

```json
{"bypass_actors":[],"conditions":{"ref_name":{"exclude":[],"include":["~DEFAULT_BRANCH"]}},"current_user_can_bypass":"never","enforcement":"active","id":26707580,"name":"main: merge only when up to date and green","rules":[{"parameters":{"do_not_enforce_on_create":false,"required_status_checks":[{"context":"gate","integration_id":15368},{"context":"integration","integration_id":15368},{"context":"browser-smoke","integration_id":15368},{"context":"merge-train/verified"}],"strict_required_status_checks_policy":false},"type":"required_status_checks"},{"type":"non_fast_forward"},{"type":"deletion"}],"updated_at":"2026-12-09T19:04:38.081+01:00"}
```

`gh api repos/wladku/Vereino/rules/branches/main` → `["required_status_checks","non_fast_forward","deletion"]`. `gh api repos/wladku/Vereino/branches/main/protection` → `404 Branch not protected` (the ruleset is the only protection).

Probe PR #1364, head `f8691f26`, at 2026-12-09T18:14:09Z (`gh pr view 1364 --json ...`):

```
PR #1364 state=OPEN draft=false head=f8691f26 mergeStateStatus=BLOCKED mergeable=MERGEABLE labels=do-not-merge
  gate=COMPLETED/FAILURE https://github.com/wladku/Vereino/actions/runs/48370101994/job/148539682378
  browser-smoke=QUEUED/
```

Closed unmerged: `{"mergedAt":null,"state":"CLOSED"}`; `git ls-remote origin refs/heads/test/eng-test-02-probe-issue-741` → nothing.

## Security settings evidence (2026-12-09)

- `gh api repos/wladku/Vereino/code-scanning/default-setup` → `state: configured`, `query_suite: default`, `runner_type: standard`. Analyses on `main`: `/language:actions` 0 results, `/language:javascript-typescript` 6 results.
- `gh api repos/wladku/Vereino/dependency-graph/sbom` answers (2383 packages).

## Alert triage

| Alert | Finding | Decision |
|---|---|---|
| Dependabot #128, #129 | `tar` 7.5.24 < 8.0.0, async extract DoS (GHSA-343g-5v7x-x325, GHSA-5qxq-cgm8-6j7r), high | **Dismissed, tolerable risk.** Reached only through `node-gyp@npm:latest` 13.1.0, the implicit native-build dependency Yarn adds; node-gyp unpacks only the Node headers tarball it downloads from nodejs.org and checks against SHASUMS256, never an untrusted archive, and only at install time. The fix is node-gyp 13.2.0 (tar `^8.0.2`), published 2026-12-09 06:56 UTC, so the 5-day `npmMinimalAgeGate` of `.yarnrc.yml` refuses it until 2026-12-14; Renovate's weekly lock-file maintenance picks it up after that. |
| CodeQL #1, #2, #3 | `js/clear-text-logging`, `packages/app/scripts/vereino-ephemeral.mjs` | **Dismissed, false positive.** The log lines print `BASE_URL` (`http://127.0.0.1:<port>`), the fixed seeded test e-mail or an internal error message; the test-only secrets in the same env object are never logged. |
| CodeQL #4 | `js/insecure-randomness`, same file | **Dismissed, false positive.** `Math.random` in `findFreePort` only picks a local TCP port; secrets there come from `crypto.randomBytes`/`randomUUID`. |
| CodeQL #5 | `js/incomplete-url-substring-sanitization`, `scripts/__tests__/backup-vault.test.mjs` | **Dismissed, used in tests.** A fetch stub routing a fake ping URL. |
| CodeQL #6 | `js/incomplete-sanitization`, `web_push/services/__tests__/allow-list-registered.test.ts` | **Dismissed, used in tests.** A RegExp built from notification type ids read from repository source. |

After triage: `gh api 'repos/wladku/Vereino/code-scanning/alerts?state=open'` → 0; `gh api 'repos/wladku/Vereino/dependabot/alerts?state=open'` → 0.

## Decisions

- **No `--no-time-gate` and no `resolutions` override for tar.** Forcing node-gyp 13.2.0 today means bypassing the supply-chain age gate for a package released hours ago, and forcing tar 8 under node-gyp 13.1.0 is a major-version `resolutions` override (P6, Ask First). Both trade a real safeguard for a build-time DoS with trusted input; a dismissal with the reason is the S14.3 route. Tried `yarn up -R node-gyp` and a re-resolve of the lockfile entry: both stay on 13.1.0 because of the gate; `yarn.lock` is unchanged.
- **Probe labelled `do-not-merge`.** The #576 lesson said an unlabelled PR is skipped by the merge train; `trainQueue` in `scripts/merge-train-plan.mjs` takes every non-draft PR without a skip label, so an unlabelled probe would have joined the batch queue. Lesson and section 8 corrected.
- **Section 8 follows the batch train.** The live ruleset is in the batch-train form of section 2 (`merge-train/verified` required, up to date off), so section 8 now names both forms instead of the one-PR form only. The engineering spec's ENG-TEST-02 row still names the one-PR form (`strict`); left unchanged, as the batch train spec governs that switch.
- **CodeQL findings dismissed, not fixed.** All six sit in dev/test tooling with no path from user input; changing a 100 %-covered script to silence a taint heuristic adds churn without risk reduction.

## Files changed

- `docs/ops/github-settings.md`
- `.ai/lessons/ruleset-check-reads-merge-state-not-a-merge-attempt.md`
- `.ai/runs/2026-12-09-issue-741-github-hardening.md`

## Commands and results

- `yarn lessons:check` — `Lessons catalog is valid`.
- `yarn verify` — `[verify] all 27 step(s) passed` (exit 0).
- `yarn guard` — no blocking findings.

## Open problems / next steps

- Section 2 still lists linear history and the pull request requirement as not in the ruleset; the owner's call, outside #741.
- When Renovate's lock-file maintenance moves node-gyp to 13.2.0+ (after 2026-12-14), `yarn why tar` should show tar 8.
