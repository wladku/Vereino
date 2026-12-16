# Run: issue #1580 — club access state rollout sync in the pre-deploy step

- **Trigger:** cezar `vereino-issue` run `0ffa3ebb-6a0b-4228-9666-d4fe3bdbab76` (label `cezar` on #1580), skill `om-auto-fix-issue`.
- **Issue:** #1580 (follow-up of #1529 / PR #1534, QA note 1). **Spec:** `.ai/specs/2026-12-13-vereino-club-access-state.md` (*Rollout* 1, DD-AS07).
- **Branch:** `chore/issue-1580-club-access-rollout-sync`.

## Goal

After a deploy, every counted club has its `club_core_access_states` row without a manual command, and no notice is
sent twice.

## Steps

1. Duplicate guard: no other queued/running run for #1580. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Read `scripts/vereino-predeploy.sh`, `pilot_register` CLI `access-state sync` and `services/access-state-sync.ts`.
3. Added the step to `scripts/vereino-predeploy.sh` (runs on the VPS `migrate` job and through the Railway alias).
4. Added the integration test `ISSUE-1580` that runs the script's own `if … fi` block (narrowed to one club).
5. Docs: `docs/ops/deploy.md` (*Club access state sync*), `docs/ops/clubs.md` (no manual command after the deploy),
   spec changelog file.

## Decisions

- **Pre-deploy step, not only a checklist line** (the issue's first option): it runs after the migrations, so the table
  exists; the command is idempotent (an unchanged state writes nothing; dispatch keys and sent stamps stop a resend).
- **Guarded on `VEREINO_OPERATOR_TENANT_ID`:** the command fails with `configuration_missing` without the operator
  scope, which would fail every deploy of an instance without the register and the CI `image-smoke` pre-deploy on an
  empty database. Skipped with a log line instead.
- **Non-blocking on failure (`|| echo … >&2`):** unlike the migration, role-ACL and encryption steps, a failed sync
  leaves at most one day of drift that the daily job repairs (spec *Risks*); a club with a persistent failure must not
  block every later release. The warning names the step in the deploy log.
- **Notices on (no `notify: false`):** the same behaviour as the documented manual command; a due notice goes once,
  either from the deploy step or the daily run. No CLI contract change.

## Files changed

- `scripts/vereino-predeploy.sh`
- `packages/app/.ai/qa/tests/pilot_register/ISSUE-1580-predeploy-access-state-sync.spec.ts`
- `docs/ops/deploy.md`, `docs/ops/clubs.md`
- `.ai/specs/changelog/2026-12-13-vereino-club-access-state/2026-12-15-issue-1580-predeploy-sync.md`
- this log

## Commands and results

- `yarn test:integration:vereino --filter ISSUE-1580`, first run: failed at the last assertion — my test expected
  `status: 'trial'` after the daily run, which had moved the club to `deciding` (verbatim:
  `- "status": "trial", + "status": "deciding"`). Fixed the test to compare with the state after the daily run.
- `yarn test:integration:vereino --filter ISSUE-1580`, second run: `1 passed (2.0m)`.
- `sh -n scripts/vereino-predeploy.sh`: syntax ok.
- `yarn guard` then `yarn verify`: `[verify] all 27 step(s) passed`.

## Open problems / next steps

- None in code. The CI jobs `image-smoke` / `vps-smoke` run the pre-deploy script on an empty database without
  `VEREINO_OPERATOR_*`; the new step is skipped there (log line only).
