# Run: give the Vault image's copied files an explicit mode (#1110)

- **Trigger**: cezar run `b58ca453-7bfa-494d-9ada-c20777a05ac2` (`om-auto-fix-issue`, label `cezar` on #1110, 2026-12-04).
- **Issue**: #1110 (owner-authored bug, follow-up of #1107 / #1089). No spec (direct bug fix).
- **Branch**: `fix/issue-1110-vault-image-copied-file-mode`.

## Goal

`docker/vault/Dockerfile` copied `vault.hcl`, `policies/` and the entry script without an explicit mode. Built from a
checkout made with umask 077 (cezar worktrees), the `vault` user the image's entrypoint drops to could not read its
configuration and the server exited.

## Steps

1. Duplicate guard: no other queued/running run for #1110. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Reproduced from this umask-077 worktree: the image built from `HEAD`'s Dockerfile logged
   `open /vault/config/vault.hcl: permission denied` and `[vereino-vault] the Vault server exited during start`.
3. Fix: one `RUN` (the build runs as root) sets `0644` on `vault.hcl`, `a+rX` recursively on `/vault/policies` and
   `0755` on the entry script, the same pattern as `docker/backup/Dockerfile` (#924).
4. Verified: the fixed image starts, `/vault/config/vault.hcl` and the policies are `-rw-r--r--`, `/vault/policies` is
   `drwxr-xr-x`, `vault status` answers (uninitialised, sealed, exit 2) and the entry script logs
   `Vault is not initialised`.
5. Ran `scripts/vps-smoke.sh` from the same worktree without a manual `chmod` (result below).
6. Updated lesson `testcontainers-copy-keeps-checkout-file-mode` with this occurrence.

## Decisions

- `RUN chmod` instead of `COPY --chmod`: an octal `--chmod` on the copied `policies/` directory would set the directory
  itself to `0644` (untraversable); `chmod -R a+rX` gives directories `x` and files only `r`. It also does not depend on
  the BuildKit frontend version, and matches the backup Dockerfile.
- No new guard in `scripts/check-dockerfiles.mjs`: out of scope for a priority-low fix; suggested as a follow-up in the PR.

## Files changed

- `docker/vault/Dockerfile`
- `.ai/lessons/testcontainers-copy-keeps-checkout-file-mode.md`
- `.ai/runs/2026-12-04-issue-1110-vault-image-file-mode.md`

## Commands and results

- `docker build` + `docker run` of `HEAD`'s Dockerfile: `open /vault/config/vault.hcl: permission denied`.
- `docker build` + `docker run` of the fixed Dockerfile: Vault up, uninitialised, sealed.
- `scripts/vps-smoke.sh`: exit 0 from this umask-077 worktree, no manual `chmod`; deploy a reports `"vault":"uninitialized"` and every check ends `PASS: the VPS stack and vereino-deploy work end to end`.
- `yarn verify`: `[verify] all 25 step(s) passed`.

## Open problems / next steps

- None for this issue. A `check-dockerfiles` rule could catch an unmoded `COPY` into an image that drops to a non-root
  user (fourth occurrence of this fault).
