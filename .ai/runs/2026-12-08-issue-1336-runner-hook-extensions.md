# Run log — #1336 third failure: the runner refuses extensionless job hooks (PR #1337)

- **Trigger**: cezar run `c83406aa-4976-44e2-a30f-e5a838dc2db8` (workflow `vereino-pr`, skill `om-auto-fix-pr`), owner
  instruction: add the third failure recorded on #1336 to PR #1337 and make sure the PR covers the second one.
- **Issue / PR**: #1336 / #1337, branch `fix/issue-1336-slot-units-chdir-first-start` (worked on a detached HEAD at its
  tip, pushed with `git push origin HEAD:fix/issue-1336-slot-units-chdir-first-start`). No spec (bug fix, `direct`).

## Steps

1. Duplicate guard: no other queued/running run for 1336/1337.
2. Second failure (`uv_cwd` ENOENT): already covered by the PR's first commit (`reset-slot` starts with `cd /` and runs
   `cd "$dir"` before `corepack enable`; asserted in the render test). No change needed.
3. Third failure: runner 2.338.2 rejects `ACTIONS_RUNNER_HOOK_JOB_STARTED`/`_COMPLETED` paths without `.sh`, `.ps1` or
   `.js`. In `scripts/ci-runner-setup.sh`:
   - hooks written as `job-started.sh` / `job-completed.sh`; unit `Environment=` lines, the slot `.env` from `reset-slot`
     and the `chmod` follow;
   - `install_helpers` deletes the extensionless `job-started` / `job-completed` of an older install (`LEGACY_HOOKS`);
   - new `audit_hooks` (run by `install` and `status`): warns when the runner unit or a slot `.env` names a hook path
     without `.sh`/`.ps1`/`.js`, or an extensionless hook is left in `LIBEXEC_DIR`.
4. `scripts/check-ci-runners.mjs` `SETUP_ISOLATION` lines now require the `.sh` paths.
5. Tests (`packages/app/scripts/__tests__/ci-runner-setup.test.mjs`): renamed files; new test that every hook line in the
   unit and the slot `.env` ends in `.sh`, names an existing hook and both agree, and that a reinstall deletes the old
   files; new `audit_hooks` test (clean install, old unit, old slot `.env`, leftover file, missing unit).
6. Runbook `docs/ops/ci-runners.md`: hook paths, the recovery block now covers the third failure (install, stop,
   reset-failed, start, status, then `CI_SELF_HOSTED=true`).
7. Lesson `.ai/lessons/actions-runner-job-hooks-need-a-script-extension.md`.

## Decisions

- `audit_hooks` returns non-zero on a finding but `install`/`status` ignore it (`|| true`), like the other audits warn.
- The runbook adds `stop` before `start`: an idle slot keeps the hook environment it started with until restarted.
- Nothing was run on the server's runner services; `audit_hooks` was only sourced read-only against this host's
  installed unit and libexec (it reported the unit's extensionless paths and both old hook files, as expected).

## Verification

- `node --test packages/app/scripts/__tests__/ci-runner-setup.test.mjs packages/app/scripts/__tests__/check-ci-runners.test.mjs`:
  32 pass, 0 fail. A first run failed because the test set `LIBEXEC_DIR` through the environment, which the script
  overrides, so the host's real `/usr/local/libexec/vereino-ci/job-started` was read; the test now sets it after sourcing.
- `yarn ci-runners:check`: `8 workflow(s); self-hosted runners only for trusted events in ci.yml; runner instances isolated`.
- `shellcheck` v0.10.0 (`koalaman/shellcheck:v0.10.0`) on `scripts/ci-runner-setup.sh`: exit 0.
- `yarn lessons:check`: valid.
- `yarn verify`: all 27 steps passed.
- No integration test applies (no app route, command, subscriber or page changed).

## Files changed

- `scripts/ci-runner-setup.sh`, `scripts/check-ci-runners.mjs`
- `packages/app/scripts/__tests__/ci-runner-setup.test.mjs`
- `docs/ops/ci-runners.md`
- `.ai/lessons/actions-runner-job-hooks-need-a-script-extension.md`
- `.ai/runs/2026-12-08-issue-1336-runner-hook-extensions.md`

## Next steps (owner, on cezar-ws, after merge)

`install`, `stop`, `systemctl reset-failed 'vereino-ci-runner@*'`, `start`, `status`; then `CI_SELF_HOSTED=true` and
check a job passes *Set up job* and a fork PR is still refused.
