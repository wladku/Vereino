# Run: issue #955, registry, deploy workflow and the staging host (VPS spec phase 3)

- **Date**: 2026-11-30
- **Trigger**: cezar task `3b836310` (vereino-issue workflow, `om-auto-fix-issue`), feature route.
- **Issue / spec / branch**: #955 (E33-S04, epic #934) / `.ai/specs/2026-11-29-vereino-own-vps.md` phase 3 /
  `feat/issue-955-vps-deploy-workflow`. The PR uses `Refs #955`: the owner actions O-1…O-4 and the exit gate stay open.

## Goal

The repository part of phase 3: `.github/workflows/deploy.yml` (`image`, `deploy-staging`, `deploy-production`,
`rollback`, actions pinned), an idempotent `deploy/vps/host-setup.sh` checked by shellcheck in CI, `docs/ops/vps.md`,
`docs/ops/github-settings.md` (environments, reviewers, secrets), `key-store.md` setup as Compose; `ci-runners.md`
only if the deploy job needs a runner on the tailnet (it does not).

## Steps

1. Duplicate guard: only this run for #955. No open PR references it. Claimed the issue (assignee, `in-progress`, claim
   comment naming the run, worktree and branch). Renamed the branch from `cez/955`.
2. Read the spec (phase 3, DD-H09…DD-H14, DD-H17, DD-H18, Q-H02/Q-H07 answers, owner actions), phase 2's
   `bin/vereino-deploy`, `compose.yml`, `vps-smoke.sh`, the env templates, `ci.yml`, `release.yml`,
   `check-ci-runners.mjs`, `key-store.md`, `deploy.md`, `github-settings.md`, BC §7.
3. Resolved the pinned SHAs of `docker/setup-buildx-action` v4.4.1, `docker/login-action` v4.8.0,
   `docker/build-push-action` v7.4.0, `actions/attest-build-provenance` v4.2.2, `tailscale/github-action` v4.4.0
   through the GitHub API, and actionlint 1.7.12 with its release checksum.
4. Wrote `deploy.yml`, `scripts/vps-deploy-ssh.sh`, the dispatch step in `release.yml`, the CI job `ops-lint`
   (shellcheck on the host and deploy scripts, actionlint on every workflow).
5. Wrote `deploy/vps/host-setup.sh` and `deploy/vps/systemd/vereino-firewall.service`; small change to
   `bin/vereino-deploy` (the GHCR token as `GH_TOKEN` for `gh attestation verify`) and four shellcheck findings in it.
6. Docs: `docs/ops/vps.md` (new), `github-settings.md` section 10, `key-store.md` → *On a host of Vereino's own*,
   pointers in `deploy.md`, `ci-runners.md`, `deploy/vps/README.md`, BC §7, spec changelog file.
7. Gate and smoke (results below).

## Decisions and reasons

- **Production is dispatched by `release.yml`.** release-please tags with the workflow's `GITHUB_TOKEN`, and GitHub
  starts no workflow for that push; `workflow_dispatch` is the exception. So `release.yml` runs
  `gh workflow run deploy.yml --ref <tag> -f action=deploy-production`, which also makes `github.ref` the tag, so the
  `production` environment can restrict deployments to tags `v*`. A tag pushed by a maintainer still triggers
  `push: tags`.
- **The staging record is a commit status** `vereino/deploy-staging` whose description is the digest. A deployment that
  GitHub records for an environment job of a `workflow_run` run carries the default branch's tip, not the built
  commit; the status is on the right commit, and the production job deploys exactly the digest staging ran (cross-checked
  against GHCR's `sha-<commit>`). The merge train reads statuses of PR heads only, so the new context does not touch it.
- **The production job waits after approval** (up to 75 min) for that status, within the four jobs the spec names.
- **`org.opencontainers.image.created` is the commit time** (UTC), not the build time, so `vereino-deploy`'s downgrade
  check follows `main`'s order even when an older commit's CI is re-run.
- **Plain image manifests** (`provenance: false`, `sbom: false`) so `vereino-deploy` reads labels with
  `docker buildx imagetools inspect` exactly as `vps-smoke` proves; the provenance is GitHub's attestation from
  `actions/attest-build-provenance`, which `vereino-deploy` verifies with `--signer-workflow .../deploy.yml`.
- **Off switch `VPS_DEPLOY_ENABLED`.** Without it every merge would push images and run a red `deploy-staging` until
  the owner has bought the host and set the environment; with it, merging this PR changes nothing.
- **Public image shape.** The Enterprise overlay passes its token as a build argument, which would land in the build
  record; it needs a build secret first (follow-up, noted in `vps.md`).
- **Tailscale for CI:** an ephemeral, tagged, reusable auth key per environment (`TAILSCALE_AUTHKEY`), as the spec
  says; Tailscale's OIDC federation would remove even that secret and is a possible later step.
- **host-setup.sh safety:** it refuses to harden sshd without a maintainer key, and does not apply the firewall while
  the host is off the tailnet (SSH closes to the internet). The firewall is its own nftables table with its own
  systemd unit, never `flush ruleset`, so Docker's and Tailscale's rules stay. The `deploy` key line uses
  `restrict,command=…` (DD-H11) in a root-owned home; no `Match` block in the sshd drop-in, because a `Match` in an
  included file would swallow the rest of Debian's `sshd_config`. Maintainers get passwordless sudo through the group
  `vereino-maint` (keys only, no password exists), and `usermod -p '*'` instead of a locked password, which sshd
  refuses without PAM. `SSH_ORIGINAL_COMMAND` is kept through sudo with `Defaults:deploy env_keep`.
- **`gh` reads the token from `GH_TOKEN`**, not `gh auth login`, which demands scopes a `read:packages` token lacks.

## Files changed

`.github/workflows/deploy.yml` (new), `.github/workflows/ci.yml` (`ops-lint`; three actionlint nits),
`.github/workflows/release.yml`, `scripts/vps-deploy-ssh.sh` (new), `deploy/vps/host-setup.sh` (new),
`deploy/vps/systemd/vereino-firewall.service` (new), `deploy/vps/bin/vereino-deploy`, `deploy/vps/README.md`,
`docs/ops/vps.md` (new), `docs/ops/github-settings.md`, `docs/ops/key-store.md`, `docs/ops/deploy.md`,
`docs/ops/ci-runners.md`, `BACKWARD_COMPATIBILITY.md`,
`.ai/specs/changelog/2026-11-29-vereino-own-vps/2026-11-30-issue-955-phase-3.md`, this log.

## Commands and results

- `docker run koalaman/shellcheck:stable deploy/vps/host-setup.sh deploy/vps/bin/vereino-deploy scripts/vps-deploy-ssh.sh scripts/vps-smoke.sh`
  → first run: SC2094 (false positive), SC2034 in the checks of `host-setup.sh`; SC2115, SC2045, SC2016, SC2015 in
  `vereino-deploy`; SC2016 in `vps-deploy-ssh.sh`. Fixed or annotated → clean.
- `docker run rhysd/actionlint` on all workflows → `deploy.yml` and `release.yml` clean; `ci.yml` had SC2086 (line
  136) and SC2034 (`attempt`, lines 220 and 353) → fixed → exit 0.
- Debian trixie container: `visudo -c` on the sudoers rules (parsed OK), `nft -c -f` and two consecutive `nft -f` of
  the firewall file (idempotent), `sshd -t` and `sshd -T` with the drop-in (`permitrootlogin no`,
  `passwordauthentication no`, `kbdinteractiveauthentication no`, `allowtcpforwarding no`, `allowgroups vereino-ssh`).
- Key-file validator: a plain key and a key with comments accepted; a key with `command=` options, an empty file and a
  malformed key refused.
- `yarn verify`: see *Gate* below.

## Gate

- `yarn verify` (first run) failed at `ci-runners:check`: `.github/workflows/deploy.yml:193/295/326: names a self-hosted
  runner outside runs-on` — the Tailscale hostname `vereino-ci-<run id>` matched the runner label pattern. Renamed it
  `vereino-deploy-run-<run id>` (and the docs' tag to `tag:vereino-deployer`); `yarn verify --from ci-runners:check`
  passed; then one full run: **all 25 steps passed**.
- `scripts/vps-smoke.sh` locally (the changed `vereino-deploy`): exit 0 — unattested digest refused on `staging`,
  refused forced command, deploy `a`, club and instance host 200 over HTTPS with unknown host failing TLS and the TLS
  gate closed from outside, 5432/6379/8200 closed, `overlap` deploy of `b` with 195 requests and 0 failed, downgrade
  refused, failed migration of `c` left `b` serving, rollback to `a` without migration.
- `yarn guard --base origin/main`: no blocking findings (warnings: the three workflow files changed, reviewed).
- No integration test (`packages/app/.ai/qa/tests`) is added or changed; no app code changed.

## Open problems / next steps

- Owner actions O-1…O-4 (`docs/ops/vps.md`), then the exit gate: two `main` commits deployed by CI, a failing deploy
  leaving the previous release serving, the checks with an external port scan, Vault, DRILL-H02.
- `host-setup.sh` has not run on a real VPS yet (none exists); its pieces were checked in a container, and the first
  owner run is the end-to-end test. The first `deploy.yml` run happens only after `VPS_DEPLOY_ENABLED=true`.
- Follow-up: the Enterprise overlay image needs the private token as a build secret before `deploy.yml` can build it.
