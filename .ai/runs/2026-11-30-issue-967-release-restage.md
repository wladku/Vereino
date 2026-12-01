# Run: issue #967 — a release commit can lose its staging status

- **Goal and trigger:** cezar run `859206b5-a30e-4d7c-8827-329ed1393d76` (workflow `vereino-issue`, issue labelled
  `cezar`), skill `om-auto-fix-issue`. Implement the owner decision on #967 (comment of 2026-11-30): options (a) and
  (c), option (b) rejected; keep the DD-H10 gate otherwise unchanged; update the VPS spec and `docs/ops/vps.md`.
- **Spec / issue / branch:** `.ai/specs/2026-11-29-vereino-own-vps.md` (DD-H10, DD-H11, DD-H12); #967; branch
  `feat/issue-967-release-tag-staging-status`.

## Steps

1. Duplicate guard: no other queued or running run for #967. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. (a) `.github/workflows/ci.yml`: `cancel-in-progress: ${{ github.ref != 'refs/heads/main' }}` as decided, and on
   `main` a concurrency group per commit (`ci-main-<sha>`).
3. (c) `.github/workflows/deploy.yml`: `workflow_dispatch` input `allow_older` (boolean, default false); new job
   `restage-staging` (only on a dispatched `deploy-production` on a release tag with `allow_older`, only when the
   triggering actor is the repository owner); `deploy-production` now `needs: restage-staging` and runs when it
   succeeded or was skipped, otherwise unchanged.
4. `deploy/vps/bin/vereino-deploy --from-ci` accepts `deploy <digest> --allow-older`; `cmd_deploy` refuses it at
   `verify` on an `environment=production` host. `scripts/vps-deploy-ssh.sh` passes the option on.
5. `scripts/vps-smoke.sh` step 7: unknown option refused (`usage`), `--allow-older` refused on production, accepted on
   `ci` (deploys a over b), then `deploy b` again so steps 8 and 9 start from the same state as before.
6. Docs: `docs/ops/vps.md` (flow and recovery), `docs/ops/github-settings.md` (staging environment allows tags `v*`),
   `BACKWARD_COMPATIBILITY.md` §7 (additive: job, input, forced-command form), spec DD-H10/H11/H12 and a changelog file,
   `deploy/vps/README.md`; lesson `actions-concurrency-keeps-one-pending-run`.

## Decisions

- **Per-commit group on `main`, not only `cancel-in-progress: false`.** GitHub keeps one pending run per concurrency
  group, so with the owner's literal setting a third push to `main` still cancels the waiting second run, which is case
  1 of the issue again. A group of its own per `main` commit fulfils "every commit on `main` gets its image and its
  staging status"; `merge-train/**` and PR refs keep their shared, cancelling group.
- **The restage runs inside the production dispatch** (`allow_older` on `action=deploy-production`), so "after that
  staging run succeeds, the tag is promoted to production as today" is one run: `deploy-production` waits for the
  status as before and checks the digest against GHCR's `sha-<commit>` as before.
- **Owner-only, two ways:** the job fails unless `github.triggering_actor` is the repository owner; `release.yml` never
  sets the input. **Production host refuses `--allow-older` from CI** (defence in depth for DD-H11: a leaked production
  deploy key still cannot downgrade).
- The `staging` environment must allow tag refs `v*` for the restage job: an owner settings step, documented in
  `github-settings.md` section 10. Nothing deploys until `VPS_DEPLOY_ENABLED=true` (O-4), so no production step now.

## Commands and results

- `actionlint` (container, v1.7.12) on `ci.yml` and `deploy.yml`: no findings; `shellcheck` (container) on `host-setup.sh`, `vereino-deploy`, `vps-deploy-ssh.sh`, `vps-smoke.sh`: no findings.
- `scripts/vps-smoke.sh`: three runs failed while building the runner image inside the script, in `yarn install`, with Yarn's `The onCancel handler was attached after the promise settled` (fetch timeout; machine load average 35). Built the image with `docker build --network host --target runner` (first try passed), then `IMAGE=… SKIP_BUILD=1 scripts/vps-smoke.sh`: `PASS: CI's --allow-older restages an older release on staging only`, `PASS: the VPS stack and vereino-deploy work end to end`, exit 0.
- `yarn verify`: all 25 steps passed. `yarn guard`: no blocking findings (2 warnings: workflow files changed).

## Open problems / next steps

- Owner: add tag `v*` to the `staging` environment's deployment refs when setting up O-4.
