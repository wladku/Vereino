# Run log — #1336 fourth failure: the runner's run.sh ignores the slot's .path (PR #1337)

- **Trigger**: cezar run `f370798d-0bd4-4dc0-977b-b4174abceab9` (workflow `vereino-pr`, skill `om-auto-fix-pr`), owner
  instruction: the first self-hosted job (gate of CI run 48128232559, job 147696992967, runner `cezar-ws-4`, branch tip
  a7a2d08 installed) failed at `Run corepack enable` with `corepack: command not found` (exit 127); find why `.path` is
  not applied and fix it in PR #1337.
- **Issue / PR**: #1336 / #1337, branch `fix/issue-1336-slot-units-chdir-first-start` (detached HEAD at its tip, pushed
  with `git push origin HEAD:fix/issue-1336-slot-units-chdir-first-start`). No spec (bug fix, `direct`).

## Steps

1. Duplicate guard: no other queued/running run for 1336/1337.
2. Root cause, read from the installed runner release `/opt/vereino-ci/actions-runner` (2.338.2, read-only, no sudo):
   only `bin/runsvc.sh` contains `export PATH=\`cat .path\``; `run.sh` and `run-helper.sh.template` never read `.path`.
   The slot unit starts `run-slot` → `./run.sh` and sets no `Environment=PATH`, so steps ran with systemd's default
   `PATH` without the slot's `.node/bin`. Ruled out: `ProtectHome=tmpfs` + `BindPaths=$home` (the slot dir is under the
   bound home; `run.sh` itself started), the workflow order (`corepack enable` before setup-node is intended: the slot's
   Node is meant to provide it).
3. Fix in `scripts/ci-runner-setup.sh`: new `SLOT_PATH` (relative to the slot directory); `run-slot` exports
   `PATH="$PWD/$SLOT_PATH"` after `cd` into the slot, before `exec ./run.sh`; `reset-slot` writes the same value to
   `.path`.
4. Test in `packages/app/scripts/__tests__/ci-runner-setup.test.mjs`: renders `run-slot` against a temporary home with a
   stub `run.sh` and stub `.node/bin/corepack`, runs it from systemd's default `PATH`, asserts the job `PATH`,
   `command -v corepack` and the JIT args. Checked that it fails with the `export` line removed.
5. Docs: `docs/ops/ci-runners.md` (fresh-slot bullet; new troubleshooting paragraph with the owner's rerun commands).
6. Lesson `.ai/lessons/actions-runner-run-sh-ignores-the-path-file.md`.

## Commands and results

- `node --test scripts/__tests__/ci-runner-setup.test.mjs` (in `packages/app`): 22 pass, 0 fail; with the fix reverted
  the new test fails.

## Open problems / next steps

- The owner reruns `install`, `stop`, `reset-failed`, `start` (commands in `docs/ops/ci-runners.md` and the #1336
  comment), then sets `CI_SELF_HOSTED` again. Not done by this run (no sudo, no variable change).
