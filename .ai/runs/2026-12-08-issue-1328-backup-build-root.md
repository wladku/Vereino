# Run: a self-contained build root for the backup job image (#1328)

- **Trigger**: cezar `vereino-issue` run (`issue.labeled`, label `cezar`), skill `om-auto-fix-issue`.
- **Issue**: #1328 (bug, priority-medium, risk-low; follow-up of #1326).
- **Branch**: `fix/issue-1328-backup-service-image`.
- **Route**: `debugging` (ops drift) + `direct` (no spec: Dockerfile, check script, workflow and docs; no dependency,
  no migration, no secret, no Railway change).
- **Owner decision** (issue comment, 2026-12-08): option B, a self-contained build root plus a drift check; not the
  ghcr image (A) and not dropping the Railway row (C).

## Goal

On Railway a Dockerfile path other than the root `Dockerfile` builds the app image, so a `backup` service would run
without `pg_dump`/`age`. Give the backup image a directory Railway can build as its Root Directory.

## Steps

1. Duplicate guard (`/api/v1/runs`): only this run for 1328. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Read the open sibling PR #1330 (#1326, `vault` Root Directory) to align the approach and the deploy.md wording.
3. `docker/backup` became the build context: the five scripts the image needs are mirrored byte for byte at the same
   relative paths (`docker/backup/scripts/backup-{common,dump,restore}.mjs`, `docker/backup/scripts/vps-host-check.mjs`,
   `docker/backup/packages/app/scripts/vereino-ops-signal.mjs`), so the image layout (`/backup/...`) and the scripts'
   relative imports are unchanged. `docker/backup/Dockerfile` copies relative to its directory.
4. `scripts/check-dockerfiles.mjs` (`dockerfiles:check`, already a `yarn verify` step): `BUILD_ROOTS` lists the build
   root and its mirrors; `checkBuildRoots` fails on a `COPY`/`ADD` source outside the directory and on a missing or
   stale mirror; `--write` (`writeBuildRootMirrors`) refreshes the mirrors. Unit tests keep 100 % coverage.
5. Build callers use the directory as context: `.github/workflows/deploy.yml`, `scripts/vps-smoke.sh`,
   `packages/app/scripts/__tests__/backup-drill.e2e.mjs`, the restore-drill command in `docs/ops/backups.md`.
6. Docs: `docs/ops/deploy.md` (the `backup` row: Root Directory `docker/backup`, empty Dockerfile path, watch paths;
   new paragraph *A Dockerfile outside the repository root*), `docs/ops/backups.md` (job image build context and
   mirror rule; Railway pointer), `railway.backup.toml` (reference values: no `dockerfilePath`).

## Decisions

- Mirrors at the same relative paths instead of a flatter layout: the image's `/backup` tree and every relative import
  (`vps-host-check.mjs` → `../packages/app/scripts/vereino-ops-signal.mjs`) stay exactly as before.
- The check lives in `check-dockerfiles.mjs` (an existing gate step), not a new script.
- The vault build root (#1330, still open) is not added to `BUILD_ROOTS` here: on `main` its Dockerfile still copies
  root-relative paths, so listing it would fail the gate until #1330 lands. Adding it afterwards is a one-line change.
- No lesson edit: #1330 extends lesson `railway-staging-drills-empty-variable-and-config-as-code` with the Root
  Directory rule; editing it here too would only conflict.

## Commands and results

- `docker build -q -t vereino-backup-1328:test docker/backup` → built; in the image `pg_dump (PostgreSQL) 17.12`,
  `age v1.3.2`, `rclone v1.75.2-DEV`, the scripts at `/backup/scripts`, `/backup/packages/app/scripts`, the recipients
  at `/backup/docker/backup/age-recipients.txt`, `backup-dump.mjs` imports.
- `node scripts/check-dockerfiles.mjs` before the mirrors existed → 10 problems (5 sources outside, 5 stale mirrors);
  `--write` → wrote the 5 mirrors, then passes.
- `node --test scripts/__tests__/check-dockerfiles.test.mjs` (packages/app) → 30 pass; coverage of
  `check-dockerfiles.mjs` 100 % lines/branches/functions.
- `yarn test:backup` → 6 pass, 0 fail.
- `yarn verify` → first run failed at `format:check` (1 unformatted file, the new test); `yarn format`, then all steps pass (final full run in the PR body).
- `yarn guard` → no blocking findings (warning: `.github/workflows/deploy.yml` changed, review it).

## Open problems / next steps

- The owner sets the Railway `backup` service to Root Directory `docker/backup` (empty Dockerfile path) and checks the
  build log for `postgresql17-client` (out of scope for the agent).
- When #1330 or this PR lands second, its deploy.md paragraph *A Dockerfile outside the repository root* conflicts
  with the other's; keep one paragraph naming both `docker/vault` and `docker/backup`.
- After #1330: add `docker/vault/Dockerfile` (no mirrors) to `BUILD_ROOTS` so its `COPY` sources are checked too.
