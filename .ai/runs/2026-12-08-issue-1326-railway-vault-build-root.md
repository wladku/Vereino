# Run: give the Vault service a build root Railway respects (#1326)

- **Trigger**: cezar `vereino-issue` run (`issue.labeled`, label `cezar`), skill `om-auto-fix-issue`.
- **Issue**: #1326 (bug, priority-high, risk-low; filed by the owner's decision session 2026-12-08).
- **Branch**: `fix/issue-1326-railway-vault-build-root`.
- **Route**: `debugging` (ops drift) + `direct` (no spec: Dockerfile, workflow and docs only; no dependency, no
  migration, no contract surface).

## Goal

The staging `vault` service on Railway built the app's root `Dockerfile` although its Dockerfile path named
`docker/vault/Dockerfile`. Give Vault a layout Railway builds regardless of that setting, and document it.

## Steps

1. Duplicate guard (`/api/v1/runs`): only this run for 1326. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Root cause: the repository already had the same failure for `docker/backup/Dockerfile` (lesson
   `railway-staging-drills-empty-variable-and-config-as-code`): on this project a Dockerfile path other than the root
   `Dockerfile` is not honoured (root `railway.toml` config as code and/or Railpack detection of the root `Dockerfile`).
3. Railway docs (monorepo, Dockerfiles, config as code; fetched 2026-12-08): with a Root Directory Railway "will only
   pull down files from that directory" and uses the `Dockerfile` at its root; the config file "does not follow the
   Root Directory path". So a Root Directory `docker/vault` puts neither the root `Dockerfile` nor the root
   `railway.toml` in reach.
4. `docker/vault/Dockerfile`: `COPY` sources relative to `docker/vault` (same image otherwise: digest-pinned Vault
   1.21, `vault.hcl`, policies, entry script, chmods, `ENV`, entrypoint).
5. Build context `docker/vault` in `.github/workflows/deploy.yml`, `scripts/vps-smoke.sh`, `docs/ops/backups.md`
   (restore-drill command). The integration runner (`vereino-ephemeral-vault.mjs`) copies the files into the pinned
   image itself and reads only the `FROM` line, so it is unchanged; `check-dockerfiles.mjs` reads the file by path and
   does not build it.
6. Docs: `docs/ops/key-store.md` *Setup* step 1 (Root Directory `docker/vault`, empty Dockerfile path, no
   `RAILWAY_DOCKERFILE_PATH`, watch paths, build-log check); `docs/ops/deploy.md` *Railway service settings* (a `vault`
   row, *A Dockerfile outside the repository root*, the builder paragraph).
7. `backup`: its Dockerfile copies `scripts/…` and `packages/app/scripts/…`, so a Root Directory cannot build it.
   Filed follow-up #1328 and marked the `backup` row as not settled.
8. Lesson `railway-staging-drills-empty-variable-and-config-as-code` extended with the second occurrence and the rule.

## Decisions

- Root Directory over an image source for Vault: the issue asked for a build root, it needs no registry credentials
  on Railway, and the build stays on Railway like app and worker.
- Backup not restructured here: moving its scripts would touch the backup and VPS tooling; out of this fix's scope.

## Commands and results

- `docker build -q -t vereino-vault-1326:test docker/vault` → built; in the image `vault version` = `Vault v1.21.4`,
  `/vault/config/vault.hcl` 0644, entry script 0755, three policies 0644.
- `yarn lessons:check` → valid.
- `yarn test:backup` → 6 pass, 0 fail (builds the backup image, starts the pinned Vault with the repo's files).
- `yarn verify` → all 27 steps passed (incl. `dockerfiles:check`, `test`, `test:scripts`, `build`).
- `yarn guard` → no blocking findings (warning: `.github/workflows/deploy.yml` changed, review it).
- `yarn test:integration:vereino --filter TEST-K01` → 1 passed (1.6 min); Vault container from `docker/vault`.

## Open problems / next steps

- The owner sets the staging `vault` service to the documented settings and checks the build log (out of scope here).
- #1328: how a Railway `backup` service gets its image.

## Follow-up pass (vereino-pr, 2026-12-08, gate FAILURE)

- CI run 48073058780, job `gate` failed in 10 s before any step: the self-hosted runner's job hooks
  (`/usr/local/libexec/vereino-ci/job-started`, `job-completed`) were rejected as "not a valid path to a script".
  That is runner infrastructure (being reworked in #1336), not this change; every other CI run on `main` and
  other branches was stuck queued at the same time.
- Branch was 0 commits behind `main`; no merge, no code change. This entry is pushed to start a fresh CI run.
