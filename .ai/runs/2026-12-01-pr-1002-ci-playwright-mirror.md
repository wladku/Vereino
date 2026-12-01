# Run: PR #1002 — integration shards 3, 4, 5, 8 red (Playwright install)

- **Trigger:** cezar `vereino-pr` run (om-auto-fix-pr), required checks `integration (shard 3/8, 4/8, 5/8, 8/8)` and
  `enterprise-overlay` failed on head `9b4b1732` (Actions run 46674956746).
- **Issue / PR / branch:** #995 / #1002 / `feat/issue-995-reminders-deciding-status-admin-view` (worked on a detached
  HEAD, pushed with `git push origin HEAD:<branch>`).

## Steps

1. Duplicate guard: no other queued or running run for 1002 / 995.
2. Read the failed jobs: every one failed in the step **Install Playwright browser**, before any test ran.
   `npx playwright install --with-deps chromium` → apt `Err … security.ubuntu.com … Connection timed out` /
   `Could not wait for server fd` for `fonts-ipafont-gothic` and `fonts-freefont-ttf`, then
   `E: Unable to fetch some archives` → `Failed to install browsers`, exit 100. Classified **infra** (Ubuntu mirror
   outage on the GitHub-hosted runner), not this PR's code. The step already drops the Microsoft apt source (#889);
   this is a different mirror.
3. Merged `origin/main` (1 commit behind: `988d99c4`, pilot club seed phase 2). No conflict; the only file both sides
   touched is `docs/ops/clubs.md` (separate sections, merged cleanly).
4. `yarn generate` → ok; `yarn typecheck` → exit 0; `yarn guard` → "No blocking findings" (warning: `AGENTS.md`
   changed, which is this PR's own approved exception entry).
5. Pushed the merge; the new push reruns every CI job, including the shards that failed on the mirror.

## Decisions

- No code change: the failure is infra; CI is not weakened. A change to `.github/workflows/ci.yml` (e.g. an apt retry)
  is outside this PR's scope.
- No integration test rerun locally: the merge had no conflict in code and changed no test of this PR; TEST-PR02,
  TEST-PR06 and TEST-PR07 passed locally in the earlier runs (PR body, comment of 2026-12-01 15:05).

## Open problems / next steps

- If the Ubuntu mirrors keep failing, an apt retry in the Playwright install step belongs in its own `ci` PR.
