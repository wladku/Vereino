# Run: issue #1056 — Enterprise token as a BuildKit secret mount, overlay pinned by SHA

- **Trigger:** cezar `vereino-issue` run `62608096-fd61-45d8-aa49-d07b3f8a08f6` (issue labelled `cezar` by the owner).
- **Issue:** #1056 (found by the security report #1032; origin #713 / PR #814). Filed by the owner; its acceptance
  criteria are the approval for the contract change (build argument removed, `ENTERPRISE_REF` now a SHA).
- **Branch:** `fix/issue-1056-enterprise-token-secret-mount`. **Spec:** `.ai/specs/2026-11-23-vereino-enterprise-package.md` DD-E12.

## Steps

1. Duplicate guard: no other queued/running run for #1056. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. `Dockerfile` stage `enterprise-source`: removed `ARG ENTERPRISE_TOKEN`; the clone `RUN` mounts the optional secret
   `enterprise_token`; `ENTERPRISE_REF` must be a 40-hex commit SHA, fetched with `git fetch --depth 1 <url> <sha>`,
   checked out and verified with `git rev-parse HEAD`; a set ref without the secret fails with a clear message.
3. `scripts/check-dockerfiles.mjs`: new rule — an `ARG` named like a secret (`TOKEN`, `SECRET`, `PASSWORD`, `PASSWD`,
   `API_KEY`, `PRIVATE_KEY`) fails `dockerfiles:check` (regression oracle: the old Dockerfile fails at line 15). Tests
   in `packages/app/scripts/__tests__/check-dockerfiles.test.mjs`.
4. Docs: `docs/ops/deploy.md` "Building an Enterprise image" (new inputs, `docker build --secret`, GitHub Actions
   `secrets:`, Railway caveat), `docs/ops/vps.md`, the comment above the app build in `.github/workflows/deploy.yml`,
   `BACKWARD_COMPATIBILITY.md` §7 entry (breaking change recorded), DD-E12 row + changelog file, lesson
   `docker-build-secrets-use-secret-mounts`.

## Decisions

- **SHA in `ENTERPRISE_REF`, not a second argument:** one input, and the issue asks for a SHA pin; a tag is refused
  rather than resolved, so no build can silently follow a moved tag.
- **No bridge for `ENTERPRISE_TOKEN`:** keeping it would keep the leak; no Enterprise image has been built yet (CI builds
  only the public shape, `docs/ops/vps.md`), so there is no consumer to break.
- **No `# syntax=` directive:** the built-in Dockerfile frontend of current BuildKit supports `--mount=type=secret`; a
  syntax image would be an unpinned extra pull.
- **CI:** `deploy.yml` builds no overlay image, so nothing passes the token today; the workflow comment documents the
  `secrets:` input for when one is added. Railway's support for Dockerfile secret mounts is undocumented (forum answers
  conflict); the runbook says to verify on a throwaway service or build the overlay in GitHub Actions.

## Commands and results

- `docker build --target enterprise-source .` (no ref) → builds, empty `/enterprise`.
- `--build-arg ENTERPRISE_REF=v1.0.0` → fails: `ENTERPRISE_REF must be a full 40-character commit SHA, got: v1.0.0`.
- `--build-arg ENTERPRISE_REF=<sha>` without secret → fails: `ENTERPRISE_REF is set but the build secret enterprise_token is missing …`.
- `--build-arg ENTERPRISE_REF=<main sha> --build-arg ENTERPRISE_REPO=wladku/Vereino --secret id=enterprise_token,env=ENTERPRISE_TOKEN`
  (a gh token) → builds; `/enterprise` holds the sources without `.git`; the token value occurs 0 times in
  `docker history --no-trunc` and `docker image inspect`. Test images removed.
- `node --test --experimental-test-coverage … check-dockerfiles.test.mjs` → all pass, 100 % line/branch/function.
- `yarn dockerfiles:check` → `2 Dockerfile(s) pinned by digest, final stages non-root, no secret build arguments`.
- `yarn verify` → first run failed at `format:check` (test file unformatted); after `prettier --write`, `yarn verify --from format:check` → `all 19 step(s) passed` (earlier steps passed in the first run).

## Open problems / next steps

- Owner: when an overlay image is first needed, either confirm on Railway that a sealed variable `enterprise_token`
  reaches the mount, or add an overlay build to GitHub Actions with `secrets: enterprise_token=…`.
- Rotate the Enterprise token if one was ever used as a build argument (the old Railway build cache may hold it).
