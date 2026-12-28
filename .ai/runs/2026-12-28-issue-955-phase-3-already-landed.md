# Run — issue #955 phase 3: the repository part is already on `main`

- **Date:** 2026-12-28
- **Trigger:** cezar `vereino-issue` run 5a6d06b2 on the `issue.labeled` event of #955 (owner unblocked it on 2026-12-28: "build the repository part only").
- **Issue:** #955 "E33-S04 — Phase 3: registry, deploy workflow and the staging host".
- **Spec:** `.ai/specs/2026-11-29-vereino-own-vps.md`, phase 3.
- **Branch:** `docs/issue-955-phase-3-already-landed`.

## Steps

1. Duplicate guard: no other queued or running run for #955.
2. Read the issue, its comments and the spec's phase 3 section.
3. Triage (`om-verify-in-repo`): the repository part landed before the issue was parked.
   - PR #958 `feat(ops): deploy workflow, host setup and VPS runbook (VPS phase 3, #955)` merged 2026-11-30 (`Refs #955`).
   - On `main`: `.github/workflows/deploy.yml` with the jobs `image`, `deploy-staging`, `deploy-production`, `rollback` (plus `restage-staging`); every `uses:` pinned to a commit SHA.
   - `deploy/vps/host-setup.sh` sets `PermitRootLogin no` and `PasswordAuthentication no` and checks both; `ci.yml` runs `shellcheck` on `host-setup.sh`, `vereino-deploy`, `vps-deploy-ssh.sh` and `vps-smoke.sh`.
   - `docs/ops/vps.md`, `docs/ops/github-settings.md`, `docs/ops/ci-runners.md`, `docs/ops/key-store.md` (Compose setup) exist.
   - Changelog file `.ai/specs/changelog/2026-11-29-vereino-own-vps/2026-11-30-issue-955-phase-3.md` records it.
4. Verdict: NO_ACTION_NEEDED for code. No claim taken; a comment on #955 says what stays open.

## Decisions

- No rebuild: the deliverables of the scope exist and are checked in CI; redoing them would only churn.
- The issue stays open: the owner actions O-1…O-4 and the exit gate (two `main` commits deployed by CI, a failing deploy leaves the previous release serving, DRILL-H02) remain, and so does the owner's privacy-notice addition of 2026-12-02 (only at the production cut-over).

## Files changed

- This run log only.

## Commands and results

- `gh pr view 958` → MERGED 2026-11-30T11:45:05Z.
- `grep` checks of `deploy.yml` jobs and pins, `host-setup.sh` sshd settings, `ci.yml` shellcheck step: all present.
- `shellcheck` is not installed on this server, so it was not rerun locally; CI's `shellcheck` step runs it on every PR.
- No gate run: the change is this log only.

## Open problems / next steps

- Owner: buy the staging host and do O-2…O-4 and the exit gate following `docs/ops/vps.md` and `docs/ops/github-settings.md`; then close #955.
