# GitHub repository settings

Settings of `github.com/wladku/Vereino` that enforce the engineering standards (`.ai/specs/2026-10-21-engineering-standards-and-patterns.md`, S1, S14, ADR-015, ADR-022). The product owner applies them in the GitHub web UI (ENG-Q-02); they are not stored in the repository, so this page is their record. Re-check them after any change to `.github/workflows/ci.yml` job names.

## Before you start

The required checks appear in the ruleset picker only after they have run once. Push the E1 branch and open its pull request first, wait for the CI run, then do step 2.

## 1. Pull request merge options

*Settings → General → Pull Requests*

- [ ] Allow squash merging — on; default commit message: **Pull request title** (release-please reads it, S1.4).
- [ ] Allow merge commits — off.
- [ ] Allow rebase merging — off.
- [ ] Always suggest updating pull request branches — on.
- [ ] Automatically delete head branches — on.

## 2. Ruleset for `main`

*Settings → Rules → Rulesets → New branch ruleset*

- Name `main`, enforcement **Active**, target branch: default branch.
- Bypass list: **empty** (administrators included, S1.1). The only exception is the break-glass procedure in S1.8, which temporarily removes a check and is recorded in a run log.
- Rules:
  - [x] Restrict deletions (rule `deletion`, added by the owner 2026-12-09, #741).
  - [ ] Require linear history.
  - [ ] Require a pull request before merging — required approvals **0** for now; allowed merge method **Squash**.
    - [ ] Require review from Code Owners — turn on only after the second maintainer's handle is in `.github/CODEOWNERS` (a sole owner cannot approve their own pull request).
  - [x] Require status checks to pass — add `gate`, `integration`, `browser-smoke` with source **GitHub Actions** (checked against the live ruleset 2026-11-24, ruleset 26707580; ENG-AC-02 as amended by the owner on 2026-11-24, #576). The merge train reads this list to decide when a PR or a batch is green, so a check outside it never holds the train. On a docs-only PR `integration` and `browser-smoke` still run and report success while the shards and the browser work are skipped (#777, SDLC.md "Validation gate"), so the list needs no change for them; never add the shard checks `integration (shard N/M)`, which a docs-only PR skips. Do **not** add `perf` (advisory, S7.6), `dependency-review` (S14.3: findings are triaged before merge), `pr-title` (runs on every PR, advisory) or `DCO` (not required: the CLA of D-035, #648, covers outside contributions).
    - **One-PR train** (`MERGE_TRAIN_BATCH_SIZE` unset or `1`): **Require branches to be up to date before merging** — on.
    - **Batch train** (`MERGE_TRAIN_BATCH_SIZE` `2`–`8`, `.ai/specs/implemented/2026-11-18-batch-merge-train.md`): **Require branches to be up to date before merging** — off, and a fourth required check **`merge-train/verified`** with source **any source** (the train sets it as a commit status with `MERGE_TRAIN_TOKEN`, not as a GitHub Actions check). The train ignores `merge-train/verified` when it judges a head and sets it itself right before each merge, in both modes. Switch-on, checks and rollback in their safe order: `docs/ops/batch-train-switch-on.md`.
  - [x] Block force pushes (rule `non_fast_forward`, added by the owner 2026-12-09, #741).

Live state, read 2026-12-09 (#741): the ruleset `main: merge only when up to date and green` (id 26707580, enforcement active, empty bypass list) holds three rules: the status checks in the batch-train form (`gate`, `integration`, `browser-smoke` from GitHub Actions plus `merge-train/verified` from any source, **Require branches to be up to date** off), **Block force pushes** (`non_fast_forward`) and **Restrict deletions** (`deletion`). Linear history and the pull request requirement are not in it; squash-only merging comes from section 1. Applying those is the owner's call. (Read 2026-11-24, #576: the status-check rule only, one-PR form.)

## 3. DCO app (optional)

DCO is not a required check (ENG-AC-02, owner decision on #576), and the app is not installed (checked 2026-11-24: no `DCO` check runs on pull requests). Commits are still signed off by project rule (`git commit -s`, `CONTRIBUTING.md`).

- [ ] Optional: install <https://github.com/apps/dco> for `wladku/Vereino` only to report an advisory `DCO` check (ADR-022). Do not add it to the ruleset.
- [ ] Set a real name and e-mail for the sign-off: `git config user.name` / `git config user.email`.

## 4. Dependency graph and code scanning

*Settings → Code security* (<https://github.com/wladku/Vereino/settings/security_analysis>)

- [x] **Dependency graph — Enable.** On, checked 2026-12-09 (#741): `gh api repos/wladku/Vereino/dependency-graph/sbom` answers. Required by the `dependency-review` job; without it the job fails with "Dependency review is not supported on this repository. Please ensure that Dependency graph is enabled". Re-run the job afterwards.
- [x] Code scanning → CodeQL analysis → Set up → **Default**. Languages: JavaScript/TypeScript; query suite: Default. High and critical alerts are fixed or triaged with a written reason before merge (S14.3). Configured by the owner 2026-12-09 (#741; `gh api repos/wladku/Vereino/code-scanning/default-setup` → `state: configured`, `query_suite: default`); it also analyses the `actions` language (the workflows).

## 5. Actions

*Settings → Actions → General*

- [ ] Allow all actions (third-party actions are pinned by commit SHA in the workflow, S14.2).
- [ ] Workflow permissions: **Read repository contents and packages permissions**.
- [x] Fork pull request workflows from outside collaborators: **Require approval for all external contributors** (set 2026-12-02; the self-hosted runners rely on it together with the runner-side guard, `ci-runners.md`).

## 6. Merge train token

*Settings → Secrets and variables → Actions → `MERGE_TRAIN_TOKEN`* (`.github/workflows/merge-train.yml`, SDLC.md "Validation gate"; read by no other workflow and passed to no third-party action, #1956)

- [ ] A fine-grained token of the owner for `wladku/Vereino` only, with **Contents**, **Pull requests**, **Issues**, **Commit statuses** and **Workflows** read and write. Pull requests write covers labels and comments on PRs; adding a label to an issue (the train mirrors `merge-train-failed` / `merge-train-conflict` onto the issue named by `issue-N` in the PR's branch) and opening the `merge-train-paused` issue need **Issues** write. **Commit statuses** write sets `merge-train/verified` (before every merge once the ruleset requires it) and `merge-train/verdict` (a PR that broke a batch alone); without it such a run fails before it merges anything.
- [ ] Changing a permission of an existing fine-grained token (*Settings → Developer settings → Personal access tokens → Fine-grained tokens → the token → Edit*) keeps the token value, so the secret needs no new value; only **Regenerate token** issues a new value, which then goes into the secret.

## 6a. Merge train variables

*Settings → Secrets and variables → Actions → Variables* (<https://github.com/wladku/Vereino/settings/variables/actions>)

- `MERGE_TRAIN_BATCH_SIZE` — unset (or `1`): the one-PR train; `2`–`8`: the batch train (an invalid value means `1`). Set together with the ruleset of section 2 in the order of `docs/ops/batch-train-switch-on.md`.
- `MERGE_TRAIN_SKIP_LABELS` — optional, comma-separated; replaces the default skip labels.
- `MERGE_TRAIN_BATCH_MAX_AGE_MINUTES` — optional, `30`–`1440`; how long a batch waits for CI before the train rebuilds it (unset or invalid: `90`). Raise it when the CI queue is long, so a batch is not rebuilt before its CI ends (set to `240` on 2026-12-02).
- `MERGE_TRAIN_AGING_HOURS` — optional, `1`–`720`; a PR open longer than this many hours ranks above `priority-medium` and below `priority-high`, whatever its own priority (unset or invalid: `24`; #1422). Lower it when `priority-low` PRs still wait for days.
- `MERGE_TRAIN_REQUIRED_CHECKS` — leave unset on this repository (the train then reads the ruleset). Only a repository without rulesets, such as the rehearsal repository, sets it.

## 6b. Self-hosted CI runners

- `CI_SELF_HOSTED` — unset by default: every CI job runs on `ubuntu-latest`. `true` sends the first integration shards of trusted events to the factory server's `vereino-ci` runners and keeps every other job on `ubuntu-latest` (#1385); set it only while the runners are online, and delete it to fall back. Setup, token, switch-on and rollback: `docs/ops/ci-runners.md` (#834).
- `CI_SELF_HOSTED_SHARDS` — unset by default, which means 4: how many integration shards (shards 1 to N, `0`–`9`) go to the factory server while `CI_SELF_HOSTED` is `true`. Tune it from measurements: `docs/ops/ci-runners.md` → *Every run uses both pools* (#1385).

## 7. Release workflow

*Settings → Actions → General → Workflow permissions* (`.github/workflows/release.yml`, ADR-021, ENG-12)

- [ ] **Allow GitHub Actions to create and approve pull requests — on.** Needed only for the fallback below, when release-please writes with the workflow's own `GITHUB_TOKEN`; without this setting such a run fails with "GitHub Actions is not permitted to create or approve pull requests". The default token permission stays read-only (section 5): the workflow asks for `contents`, `issues` and `pull-requests` write in its own job.
- **When it runs:** once a day at 02:17 UTC (`schedule`) and on a manual *Run workflow* (`workflow_dispatch`), **not on every push to `main`** (owner decision of 2026-12-19 on PR #732). With the batch train merging into `main` every ~1.5 h, a run per push rewrote the release pull request faster than a full CI run (~1.5 h with the shared runner queue) could finish, so no head ever got green checks. Now the head moves at most once a day, at night.
- [ ] **Secret `RELEASE_PLEASE_TOKEN`** (*Settings → Secrets and variables → Actions → New repository secret*; #1956): a fine-grained token of the owner (*Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token*) for `wladku/Vereino` only, with **Contents** and **Pull requests** read and write and nothing else (Metadata read is added automatically). No Workflows, Commit statuses, Issues or Administration: release-please only pushes its branch, opens or updates the release pull request and sets its labels (labels on a pull request need Pull requests write). Give it an expiry date and note the date here; when it expires, *Regenerate token* and paste the new value into the secret. Not created yet (2026-12-27): record the creation and expiry dates here when it is.
- **Which token, and why (the CI trigger):** release-please writes the release pull request with **`RELEASE_PLEASE_TOKEN`**. GitHub starts no workflow for a push made with `GITHUB_TOKEN`, but it does for a push made with a personal token, so every rewrite of the release pull request starts the normal `pull_request: synchronize` CI run and the pull request carries `gate`, `integration` and `browser-smoke` like any other. Until #1956 the workflow reused `MERGE_TRAIN_TOKEN` (section 6); the security report since 2026-12-06 (OWASP A08) flagged that a compromised version of the third-party `googleapis/release-please-action` would then get Workflows and Commit statuses write as well, so each consumer now holds only its own grant and no third-party action in any workflow receives `MERGE_TRAIN_TOKEN`. Alternatives considered: a GitHub App installation token minted in the job (`actions/create-github-app-token`) is short-lived, but needs an App, its private key as a secret and one more action; a `workflow_dispatch` of `ci.yml` from the release job would need a second trigger, scope and concurrency path in CI, and closing and reopening the pull request with `GITHUB_TOKEN` starts nothing either. Its commits show the token's owner as the author.
- **Fallback:** if `RELEASE_PLEASE_TOKEN` is unset, the workflow writes with `GITHUB_TOKEN`, the rewrite has no CI run, and the workflow turns the release pull request back into a draft, so the merge train never waits on a head without checks (then cut a release by closing and reopening it, as in step 2 below). This is the state between the merge of #1956 and the creation of the secret.
- release-please maintains only the release pull request: it creates **no tag and no GitHub release** (action input `skip-github-release: true`, #1057). The tag ruleset of section 10 lets only the owner create a `v*` tag, so the workflow could not create one anyway.

**Cutting a release** (the owner decides when; there is no fixed cadence):

1. Open the pull request titled `chore: release X.Y.Z` (labels `autorelease: pending`, `documentation`, `priority-low`, `risk-low`; opened as a draft) and read the version and the `CHANGELOG.md` section it proposes. Its head is the last nightly run's; to include later merges now, run the workflow by hand (*Actions → Release → Run workflow*).
2. Wait until `gate`, `integration` and `browser-smoke` are green on that head (the rewrite started them; nothing to close and reopen).
3. Mark it **Ready for review**. The merge train judges and merges it like any other pull request: drafts are skipped, a ready one with green checks is batched and merged.
4. **The owner creates the release** on the merge commit: *Releases → Draft a new release*, tag `vX.Y.Z` (new, target the merge commit of the release pull request on `main`), title `vX.Y.Z`, notes = the pull request's `CHANGELOG.md` section, *Publish release*. Or from a shell: `gh release create vX.Y.Z --target <merge-commit-sha> --title vX.Y.Z --notes-file <the section>`. The tag push starts `deploy.yml` (`push: tags`), whose `deploy-production` waits for the owner's approval of the environment `production` (section 10).
5. **Relabel the merged release pull request**: remove `autorelease: pending`, add `autorelease: tagged`. Until then release-please treats the release as unfinished and opens no new release pull request ("There are untagged, merged release PRs outstanding").

A ready release pull request stays ready when the nightly run rewrites it; the rewrite starts a new CI run and the train waits for it. If the nightly run rewrites it while it rides a batch, the train drops that batch (`head-moved`) and builds the next one, once a day at most; mark it ready in the day so it merges before the next night. Never remove the `autorelease: pending` label before the merge: release-please finds its open release pull request by it. Create the tag only on the release pull request's merge commit, so the tag, `.release-please-manifest.json` and `CHANGELOG.md` agree. `DCO` reports a failure on the release commits (they carry no sign-off); it is not a required check.

## 8. Verify (ENG-TEST-02)

1. Read the live ruleset as the administrator: `gh api repos/wladku/Vereino/rulesets` for its id, then `gh api repos/wladku/Vereino/rulesets/<id>`. Expect `enforcement: active`, target `~DEFAULT_BRANCH`, `bypass_actors: []`, `current_user_can_bypass: never`, the rules `required_status_checks`, `non_fast_forward` and `deletion`, and the required checks of the train mode in section 2: one-PR train `gate`, `integration`, `browser-smoke` with `strict_required_status_checks_policy: true`; batch train the same three plus `merge-train/verified` with `false`. `gh api repos/wladku/Vereino/rules/branches/main` lists the rules in force on `main`.
2. Open a throwaway pull request whose commit fails a required check, for example a type error in `packages/core/src`. Not a draft (a draft reports `DRAFT` instead of its merge state), and labelled `do-not-merge` so the merge train skips it: the train takes every other non-draft pull request, labelled or not. Once `gate` is red, `gh pr view <n> --json mergeStateStatus` reports `BLOCKED`. Never try to merge it; close it unmerged and delete its branch.

Record the result in a run log. Last recorded 2026-12-09 in `.ai/runs/2026-12-09-issue-741-github-hardening.md` (#741); before that 2026-11-24 in `.ai/runs/2026-11-24-issue-576-branch-ruleset-criterion.md` (#576).

## 9. Security settings (phase E2)

*Settings → Code security* (<https://github.com/wladku/Vereino/settings/security_analysis>) — enabled by the owner, checked 2026-11-20 (ENG-AC-13, S8.10, S17.6):

- [x] Secret scanning — on, with **Push protection** on.
- [x] Private vulnerability reporting — on (`SECURITY.md` and the issue template config point reporters to it).
- [x] Dependabot alerts — on. Dependabot security-update pull requests stay off: Renovate owns dependency updates.

Secret scanning only knows provider token formats (Stripe, GitHub, AWS …). Its generic patterns (passwords, private keys, connection strings) are not available for a user-owned repository, so the `yarn verify` step `secrets:check` (`scripts/check-secrets.mjs`) covers them, plus e-mail addresses outside reserved example/test domains. Known false positives go into `scripts/secrets-allowlist.json` with a reason.

## 10. Deploy to the hosts of Vereino's own (VPS spec phase 3)

`.github/workflows/deploy.yml` (#955, runbook [`vps.md`](vps.md)). Owner action O-4; nothing deploys until the last
step. Secrets are **environment** secrets, so a job reaches a host's credentials only through that environment and
its protection rules.

*Settings → Rules → Rulesets → New tag ruleset* (#1057, applied by the owner 2026-12-02)

- [x] **`v* tags: owner only`** (id 28558032) — enforcement **Active**; target `refs/tags/v*`; rules **Restrict
  creations**, **Restrict updates**, **Restrict deletions**; bypass list: **Repository admin** only (*always*). Only
  the owner can create, move or delete a `v*` tag, and a `v*` tag is what reaches the `staging` secrets through
  `restage-staging` and starts `deploy-production`. A maintainer with write access, a token or a workflow (also
  release-please, section 7) is refused. The `staging` environment therefore needs no reviewer for tag deployments.
  Check: `gh api repos/wladku/Vereino/rulesets/28558032` shows `target: tag`, `enforcement: active`, include
  `refs/tags/v*`, rules `creation`, `update`, `deletion`, and one bypass actor `RepositoryRole` id `5` (admin).

*Settings → Environments → New environment*

- [ ] **`staging`** — no reviewer; *Deployment branches and tags*: **Selected**, branch `main` and tag `v*` (the
  owner's restage of a release commit, `restage-staging`, #967; the job itself refuses anyone but the owner, and the
  tag ruleset above lets only the owner create a `v*` tag, #1057).
  - Variable `VPS_URL` = `https://vps.staging.vereino.org` (later `https://app.staging.vereino.org`).
  - Secrets: `VPS_SSH_HOST` (the host's tailnet name, `vereino-staging`), `VPS_SSH_KNOWN_HOSTS` (the line of
    `ssh-keyscan -t ed25519 vereino-staging`), `VPS_SSH_KEY` (the private CI deploy key of staging),
    `TAILSCALE_AUTHKEY` (the ephemeral, tagged CI auth key; renew every 90 days).
- [ ] **`production`** (phase 6, before the first production deploy) — *Required reviewers*: the owner; *Prevent
  self-review* off (the owner approves their own release); *Deployment branches and tags*: **Selected**, tag `v*` (the
  production deploy) and branch `main` (the production rollback). The same four secrets with the production host's
  values (its own deploy key and host key); variable `VPS_URL` = `https://app.vereino.org`.

*Settings → Secrets and variables → Actions → Variables*

- [ ] **`VPS_DEPLOY_ENABLED`** = `true` — only once the staging environment and host are ready (`vps.md` → *Host
  setup*). Unset or anything else: `deploy.yml` builds and deploys nothing. Delete it to stop all deploys at once.

GHCR (`ghcr.io/wladku/vereino-app`, `vereino-vault`, `vereino-backup`; DD-H09)

- [ ] After the first `image` run: each package → *Package settings* → visibility **Private**, *Manage Actions
  access* → `wladku/Vereino` with role **Write** (the workflow pushes with its `GITHUB_TOKEN`).
- [ ] **The hosts' read-only token:** a classic personal access token of a maintainer with only **`read:packages`**
  (GHCR accepts no fine-grained token), no expiry shorter than the release cadence, named `vereino-<environment>-vps`.
  It goes into `/etc/vereino/ghcr.token` on the host (`vps.md` → *Host setup* step 4) and nowhere else; the same login
  goes into `ghcr_user=` of `host.conf`. It pulls images and reads the build attestations.

Workflow permissions stay read-only by default (section 5): `image` asks for `packages`, `id-token` and `attestations`
write, `deploy-staging` and `restage-staging` for `statuses` write (the `vereino/deploy-staging` status the production
deploy reads). Check after setup: a merge to `main` shows a
`Deploy` run with green `image` and `deploy-staging`, and the merge commit carries the status
`vereino/deploy-staging` with its digest.

## 10a. Enterprise image for Railway staging

`.github/workflows/enterprise-staging-image.yml` (#1520, runbook [`deploy.md`](deploy.md) → *Enterprise image for
Railway staging*).

*Settings → Environments → `enterprise-staging`* (the first run creates it if it does not exist)

- [ ] *Deployment branches and tags*: **Selected**, branch `main` only. No reviewer.
  - Secret **`ENTERPRISE_TOKEN`**: a fine-grained personal access token for the one repository
    `wladku/vereino-enterprise` with only *Contents: read*. As an environment secret, a workflow edited on another
    branch never reaches it (a repository secret of the same name also works, without that protection).

*Settings → Secrets and variables → Actions → Variables*

- [ ] **`ENTERPRISE_STAGING_IMAGE_ENABLED`** = `true` — builds the image after every successful `CI` on `main`.
  Unset: only manual runs.

GHCR (`ghcr.io/wladku/vereino-enterprise-app`)

- [ ] After the first run: *Package settings* → visibility **Private** (it holds closed code; the workflow fails while it
  is not), *Manage Actions access* → `wladku/Vereino` with role **Write**.

## Phase E2 settings (later)

The Renovate app is configured in phase E2 and will be added to this page then. The release workflow is section 7.
