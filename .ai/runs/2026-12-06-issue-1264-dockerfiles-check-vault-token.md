# Run: issue #1264 — dockerfiles:check covers the Vault image; Enterprise recipe keeps the token off the command line

- **Trigger**: cezar `vereino-issue` run (label `cezar` on #1264), skill `om-auto-fix-issue` with the repo-local override.
- **Issue**: #1264 (security report findings G-3, G-7; priority-low, risk-low). Route: `direct` (minor fix, no spec).
- **Branch**: `fix/issue-1264-dockerfiles-check-vault-token`.

## Steps

1. Duplicate guard: no other queued or running run for #1264. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. `scripts/check-dockerfiles.mjs`: `docker/vault/Dockerfile` joins `DOCKERFILES`; new `ROOT_FINAL_STAGES`
   (`{ 'docker/vault/Dockerfile': 'vault' }`) lets only that file's final stage set no `USER`, and the copy-mode rule
   then checks that stage for the `vault` user the upstream entrypoint drops to (so #1110 cannot recur there).
3. Tests in `packages/app/scripts/__tests__/check-dockerfiles.test.mjs`: the exception is limited to that path and to a
   stage without `USER` (`USER root` still fails); an unpinned base, a secret `ARG`, a secret mount and an unmoded `COPY`
   fail on the vault file; `DOCKERFILES`/CLI counts updated. Coverage of the script stays 100 % lines/branches/functions.
4. `docs/ops/deploy.md`: the Enterprise fetch passes the `http.extraHeader` through `GIT_CONFIG_COUNT`/`KEY_0`/`VALUE_0`
   instead of `git -c` (checked: `git config --get http.extraHeader` reads it on git 2.53).
5. Lesson `docker-build-secrets-use-secret-mounts` extended with both rules.

## Decisions

- The exception keys on the exact file path and on "no `USER` in the final stage", not on the image name, so the app
  and backup images keep the strict rule and an explicit `USER root` in the vault file still fails.
- No change to any image (out of scope per the issue).

## Commands and results

- `node scripts/check-dockerfiles.mjs` → `3 Dockerfile(s) pinned by digest, …` (exit 0).
- `node --test --experimental-test-coverage … check-dockerfiles.test.mjs` → 23 pass, 100/100/100.
- `yarn lessons:check` → valid.
- `yarn verify` → first run failed at `format:check` (test file unformatted); after `yarn format`, `yarn verify --from format:check` → all 20 steps passed (the steps before it had passed in the first run).

## Open problems / next steps

None.
