# Run: #1956 — release-please gets its own narrow token

- **Trigger:** cezar `vereino-issue` run `1e692a64-2321-484e-9620-658599e5b883` on the `cezar` label of #1956 (owner, 2026-12-27).
- **Issue:** #1956 (security report since 2026-12-06, unit PR #1751; OWASP A08, minor).
- **Branch:** `fix/issue-1956-release-please-token-scope`.

## Goal

No third-party action in any workflow receives `MERGE_TRAIN_TOKEN`, and the release pull request still starts CI.

## Steps

1. Duplicate guard: no other queued or running run for #1956. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Searched every workflow for `MERGE_TRAIN_TOKEN`: only `merge-train.yml` (a `run:` step of the repository's own `scripts/merge-train.mjs`, no third-party action) and `release.yml` (passed to `googleapis/release-please-action`).
3. `release.yml`: the action and the draft fallback read the new secret `RELEASE_PLEASE_TOKEN` (`|| github.token`), never `MERGE_TRAIN_TOKEN`; header and summary texts updated.
4. `docs/ops/github-settings.md`: section 6 says the merge train token goes to no other workflow; section 7 lists the new secret as an owner checkbox (fine-grained, this repository only, Contents + Pull requests write, an expiry date), the reason, the alternatives and the fallback state until the secret exists.

## Decisions

- **Split the token by consumer (the issue's second option), not a GitHub App.** A fine-grained token with Contents and Pull requests write is enough for release-please (branch push, pull request, labels on it) and adds no action dependency; a GitHub App would need an App, its private key as a secret and `actions/create-github-app-token`. Recorded as the alternative in the doc.
- **No fallback to `MERGE_TRAIN_TOKEN`.** Until the owner creates `RELEASE_PLEASE_TOKEN`, the existing `GITHUB_TOKEN` fallback applies: the rewrite has no CI run and the release pull request turns back into a draft (release cut by close and reopen, as documented). Keeping a `MERGE_TRAIN_TOKEN` fallback would fail the issue's "done when".

## Files changed

- `.github/workflows/release.yml`
- `docs/ops/github-settings.md`
- `.ai/runs/2026-12-27-issue-1956-release-please-token-scope.md`

## Commands and results

- `yarn verify`: all 28 steps passed (2026-12-27).
- YAML parse of `release.yml`: ok.

## Open problems / next steps

- **Owner:** create the fine-grained token and the repository secret `RELEASE_PLEASE_TOKEN` (`docs/ops/github-settings.md` section 7), then run *Actions → Release → Run workflow* once and check that the rewritten release pull request gets `gate`, `integration` and `browser-smoke`. `MERGE_TRAIN_TOKEN` keeps its current grants: the train itself needs all of them.
