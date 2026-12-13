# Run: issue #1520 — Enterprise overlay image for Railway staging, built in GitHub Actions

- **Trigger:** cezar `vereino-issue` run 7f0588ac (`om-auto-fix-issue 1520`, label `cezar`, 2026-12-12).
- **Issue / spec / branch:** #1520 (epic #646) / `.ai/specs/2026-11-23-vereino-enterprise-package.md` DD-E12 /
  `feat/issue-1520-enterprise-staging-image`.
- **Approval:** owner issue ("Owner decision (2026-12-12): build this now"); no new action or dependency (the pinned
  actions of `deploy.yml` are reused), no migration, no app contract.

## Steps

1. Duplicate guard: a second run of #1520 (45a52416) was created 54 ms after this one; this one is the earliest and
   went ahead. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. New sibling workflow `.github/workflows/enterprise-staging-image.yml` (not inside `deploy.yml`, whose jobs all sit
   behind `VPS_DEPLOY_ENABLED` and the VPS environments): `workflow_dispatch` on `main` (input `enterprise_sha`, empty =
   vereino-enterprise `main` HEAD resolved to a full SHA) and `workflow_run` after `CI` on `main` behind the variable
   `ENTERPRISE_STAGING_IMAGE_ENABLED`; never `pull_request`. Preconditions fail first with a message naming
   `ENTERPRISE_TOKEN`; checkout of the private repository at the SHA into `.enterprise-build/enterprise`
   (`persist-credentials: false`), SHA check, `.git` removed; `docker/build-push-action` with `ENTERPRISE_REF` and
   `build-contexts: enterprise-source=.enterprise-build`; push of the immutable tag
   `<public sha>-<enterprise sha12>`, visibility check through the API, then `staging` moved with
   `docker buildx imagetools create`.
3. `.dockerignore` and `.gitignore` exclude `.enterprise-build`.
4. Docs: `docs/ops/deploy.md` → *Enterprise image for Railway staging* (owner steps 1–5 of the issue);
   `docs/ops/github-settings.md` section 10a (environment `enterprise-staging` limited to `main` with the secret,
   variable, GHCR package settings). Spec changelog file; lesson `private-code-build-in-public-repo-actions`.

## Decisions

- **Public logs and artifacts.** The repository is public, so its run logs, artifacts and `main` caches are readable by
  anyone (caches also by fork pull requests). The build runs with `BUILDKIT_PROGRESS=quiet`, no build summary, record
  artifact or check annotations, `provenance: false`, `sbom: false`, no attestation and no `cache-to` (it reads the
  public image's `vereino-app` scope only). Checked the pinned build-push-action (c3c9e26, v7.4.0) source: it passes
  no `--progress` and reads the three `DOCKER_BUILD_*` switches.
- **Environment `enterprise-staging`.** The job names it, so the owner can keep `ENTERPRISE_TOKEN` there limited to
  `main`; a workflow edited on another branch then never reaches the token. A repository secret also works.
- **`staging` moves only after the visibility check**, so Railway never pulls from a package that is not private.
  A failed or unreadable check fails the run loudly with what the owner must do.
- **Concurrency on the job**, not the workflow: a skipped `workflow_run` run would otherwise replace a waiting manual run.
- **No Railway build variables** reach this image (as for the VPS image); every `NEXT_PUBLIC_*` the app reads is read at
  run time on the server or set by the Dockerfile.

## Files changed

`.github/workflows/enterprise-staging-image.yml` (new), `.github/workflows/deploy.yml` (comment),
`.dockerignore`, `.gitignore`, `docs/ops/deploy.md`, `docs/ops/github-settings.md`,
`.ai/specs/changelog/2026-11-23-vereino-enterprise-package/2026-12-12-issue-1520-staging-image.md`,
`.ai/lessons/private-code-build-in-public-repo-actions.md`, this log.

## Commands and results

- `yarn dockerfiles:check`: 3 Dockerfiles pinned, no secret build arguments, only cache mounts — passed.
- `yarn ci-runners:check`: 9 workflows, passed. `yarn secrets:check`: nothing found.
- Workflow YAML parsed (python `yaml.safe_load`); actionlint is not installed on this host.
- Precondition step's shell run locally with five inputs: dispatch from a branch → error; no token → error naming
  `ENTERPRISE_TOKEN`; `enterprise_sha=v1.0` → error; a full SHA → ok; `workflow_run` with no input → ok.
- `BUILDKIT_PROGRESS=quiet docker buildx build` of a throwaway Dockerfile whose second `RUN` fails: neither step's
  output is printed, only the Dockerfile excerpt and the error line.
- `gh api users/wladku/packages/container/<name> --jq .visibility`: 404 for both packages (none pushed yet) — the
  endpoint the check uses.
- `yarn verify`: all 27 steps passed (`[verify] all 27 step(s) passed`). `yarn guard`: no blocking findings (2 warnings: workflow files changed, reviewed). After the gate started, concurrency moved from the workflow to the job; YAML re-parsed and `yarn ci-runners:check` passed again.
- No integration test: the change adds no route, command, page or test.

## Open problems / next steps

- Not run end to end here: the workflow needs `ENTERPRISE_TOKEN` and runs only on `main`. After the merge the owner
  dispatches it once (or sees it fail early, naming the secret), sets the new package to Private if the post-push check
  reports otherwise, then follows the owner steps of `docs/ops/deploy.md`.
