# Run log — #1336 CI runner slots fail with status=200/CHDIR on first start

- **Trigger**: cezar run `2773693d-a17b-4e01-b9ab-87243cfca0b1` (workflow `vereino-issue`, label `cezar` on #1336), skill `om-auto-fix-issue`.
- **Issue**: #1336 (owner-filed bug, `priority-high`, `risk-low`), plus the owner's comment on a second failure (`uv_cwd` ENOENT).
- **Branch**: `fix/issue-1336-slot-units-chdir-first-start`. No spec (bug fix, `direct`).

## Steps

1. Duplicate guard: no other queued/running run for #1336. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Root cause in `scripts/ci-runner-setup.sh`:
   - the runner unit had `WorkingDirectory=$home/runners/%i`, created only by `ExecStartPre=+reset-slot`; systemd chdirs
     before every ExecStartPre (the `+` prefix does not change that) → `status=200/CHDIR` on a fresh install;
   - `reset-slot` ran inside the slot directory, deleted and recreated it, then `runuser … corepack enable` inherited the
     deleted cwd → `uv_cwd` ENOENT;
   - `cmd_start` ran under `set -e`, so the first failing `systemctl enable --now` stopped slots 2–12.
3. Fix:
   - `WorkingDirectory=-$home/runners/%i` (missing directory not fatal);
   - `install` creates `runners/1..$SLOTS` (owner the runner user, 0750) through new `create_slot_dirs`;
   - `reset-slot` does `cd /` first and `cd "$dir"` before `corepack enable`; `run-slot` changes to its slot directory
     explicitly instead of relying on systemd's working directory;
   - `cmd_start` tries every slot, logs each failed one with its `journalctl` command, then fails naming the failed slots;
   - pre-existing shellcheck findings (SC2015 ×2, SC2119/SC2120) fixed without behaviour change so the script is clean.
4. Runbook `docs/ops/ci-runners.md` (*Start the runners*): what `start` reports now and the recovery on an existing
   install (`install`, `systemctl reset-failed 'vereino-ci-runner@*'`, `start`).
5. Lesson `.ai/lessons/systemd-working-directory-precedes-execstartpre.md`.

## Decisions

- Both the `-` prefix and the pre-created directories (the issue allowed either/or): the `-` covers a directory removed
  later (by hand, clean-up), the pre-created directories keep the first `ExecStartPre` in a real directory.
- `start` fails at the end (exit 1) rather than succeeding with warnings, so an operator script notices.
- `job-completed` keeps one pre-existing shellcheck warning (SC2155); that hook is out of this issue's scope (#1238).

## Verification

- `node --test packages/app/scripts/__tests__/ci-runner-setup.test.mjs`: 19 pass (3 new tests: `create_slot_dirs`,
  `start` all slots, `start` continuing after failed slots; render test asserts `WorkingDirectory=-…`, `cd /`, `cd "$dir"`
  before `runuser`, `run-slot` cd).
- Transient user units (`systemd-run --user --wait --collect -p WorkingDirectory=<missing> -p ExecStartPre=+mkdir …`):
  without `-` → exit 1 (CHDIR); with `-` → exit 0 and ExecStart ran inside the directory the `+` pre-step created.
- Deleted-cwd demo: `node -e process.cwd()` in a removed directory fails with `uv_cwd`; after `cd /` it works.
- `systemd-analyze verify` of the rendered `vereino-ci-runner@1.service`: exit 0, no finding for the unit.
- `bash -n scripts/ci-runner-setup.sh` ok; `shellcheck` v0.10.0 (Docker image `koalaman/shellcheck:v0.10.0`) on the
  script: exit 0; on the rendered `reset-slot`, `run-slot`, `jit-config`, `job-started`: clean.
- `yarn verify`: all 21 steps pass (first run stopped at `format:check` on the new tests; `yarn format`, then `yarn verify --from format:check` green). `yarn guard`: no blocking findings.
- No integration test applies (no app route, command, subscriber or page changed).

## Files changed

- `scripts/ci-runner-setup.sh`
- `packages/app/scripts/__tests__/ci-runner-setup.test.mjs`
- `docs/ops/ci-runners.md`
- `.ai/lessons/systemd-working-directory-precedes-execstartpre.md`
- `.ai/runs/2026-12-08-issue-1336-slot-units-chdir.md`

## Open problems / next steps

- The owner reruns `install`, `systemctl reset-failed`, `start` on cezar-ws after merge (out of scope for this run).
