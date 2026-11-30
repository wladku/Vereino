# Run: issue #961 — the runner image starts without downloading Yarn

- **Trigger**: cezar `vereino-issue` run `4ddb7b5f-a950-4af0-9fd0-2fd4cbc65cd0` (label `cezar` on #961), skill `om-auto-fix-issue`.
- **Issue**: https://github.com/wladku/Vereino/issues/961 (owner-filed; no Ask First item: no dependency, migration or contract change).
- **Spec**: `.ai/specs/2026-11-29-vereino-own-vps.md` (phase 2 follow-up); changelog file `2026-11-30-issue-961-runner-yarn-offline.md`.
- **Branch**: `fix/issue-961-runner-image-yarn-startup`.

## Steps

1. Duplicate guard (`/api/v1/runs`): no earlier run for #961. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Cause (lesson `runner-image-yarn-needs-egress`): Corepack's cache in the runner stage was root's home; `omuser`
   downloaded Yarn on its first `yarn`.
3. Probe image (node:24-alpine, same digest): `COREPACK_HOME=/usr/local/share/corepack`, `corepack install`,
   `chmod -R a+rX`, `COREPACK_ENABLE_NETWORK=0`, user `omuser`: `docker run --network none … yarn --version` printed
   `4.17.1`; with a different `COREPACK_HOME` it failed at once with "Network access disabled by the environment".
4. `Dockerfile` runner stage: the same four lines.
5. `scripts/image-smoke.sh`: an `--internal` network (DB and Redis on both); first asserts that a container there cannot
   reach `repo.yarnpkg.com`, then runs the pre-deploy, `yarn initialize`, the worker and an extra app start there (health
   checked with `docker exec … fetch`, because an internal network cannot publish a port — probed). The app that
   `smoke.mjs` checks stays on the normal network.
6. `scripts/vps-smoke.sh`: `in_app` no longer connects the one-off containers to `egress`.
7. Lesson `runner-image-yarn-needs-egress` updated: cause fixed, durable rule kept.

## Decisions

- `COREPACK_ENABLE_NETWORK=0` in the image: a later change that loses the prepared Yarn fails every smoke immediately
  instead of silently reaching the registry again.
- Compose networks unchanged: the app services keep `egress` for e-mail, Stripe and sign-in providers (out of scope).

## Results

- First `scripts/image-smoke.sh` build failed at `yarn workspaces focus` with a network timeout in the npm fetch
  step (stack ends in `Timeout.f … yarn.js:146`); a rebuild with `--progress=plain` passed unchanged, so it was a
  transient registry timeout, not this change.
- `IMAGE=<that build> SKIP_BUILD=1 scripts/image-smoke.sh`: exit 0, every offline step and `smoke.mjs` PASS.
- `IMAGE=<that build> SKIP_BUILD=1 scripts/vps-smoke.sh`: exit 0 ("the VPS stack and vereino-deploy work end to end"),
  first setup and create-club on `internal` alone.
- `yarn verify`: all 25 steps passed. `yarn guard`: no blocking findings.

## Open problems / next steps

None known.
