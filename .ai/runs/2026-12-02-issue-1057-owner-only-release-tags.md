# Run: #1057 — only the owner creates `v*` tags; release-please stops tagging

- **Trigger**: cezar run `084330ed-0c72-421e-9689-691170214a0e`, workflow `vereino-issue`, label `cezar` on #1057
  (2026-12-02). Skill `om-auto-fix-issue` with the repo-local override.
- **Issue**: #1057 (security, A01): the `staging` environment admits any `v*` tag and no rule limited who may create one.
- **Branch**: `fix/issue-1057-release-tag-owner-only`.
- **Scope source**: owner comment on #1057 (2026-12-02, OWNER): the owner applied tag ruleset `v* tags: owner only`
  (id 28558032); remaining agent work = record it in `docs/ops/github-settings.md`, make release-please maintain only
  the release pull request (no tag, no GitHub release), update release docs and the `deploy.yml` header, no other
  workflow change.

## Steps

1. Duplicate guard: `curl …/api/v1/runs` — only this run for 1057. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Read the live ruleset: `gh api repos/wladku/Vereino/rulesets/28558032` → `target: tag`, `enforcement: active`,
   include `refs/tags/v*`, rules `creation`, `update`, `deletion`, bypass `RepositoryRole` 5 (admin, always).
3. `release.yml`: action input `skip-github-release: true`; removed the step that dispatched `deploy-production` on a
   created tag (`release_created` can no longer be true) and the `actions: write` permission it alone needed; summary
   step no longer reports a release; header rewritten.
4. `deploy.yml`: header comment of `deploy-production` only (no job change).
5. Docs: `github-settings.md` section 7 (release-please makes no tag; new steps 4 owner creates the release, 5 relabel
   `autorelease: tagged`) and section 10 (tag ruleset checklist item with a `gh api` check; staging note; removed the
   `release.yml` dispatch and `actions: write` mentions); `vps.md` (flow diagram, O-4 pointer, production step);
   `deploy.md` (release definition, checklist item 1); `BACKWARD_COMPATIBILITY.md` evidence line; VPS spec flow step 3
   and engineering standards (glossary, flow, EJ-05, trigger row) with one changelog file each.
6. Lesson `workflow-token-tags-start-no-workflow` updated (deploying tags must be owner-only; `skip-github-release`
   leaves the merged PR `autorelease: pending` until relabelled).

## Decisions

- `skip-github-release` as the **action input**, not the config key: the input skips `createReleases` entirely, so
  release-please never touches the merged pull request; the per-package config key would still enter the release
  path, and its handling of the merged PR's label is less certain.
- Kept `contents: write` (release-please pushes the release branch) and the draft step unchanged ("keep the draft
  behaviour").
- Environment `staging` keeps no reviewer: the acceptance criterion is met by the ruleset (first alternative).

## Results

- `yarn verify`: all 25 steps passed (build 70 s). `yarn format:check` re-run after two comment re-wraps: 0 unformatted.
- `yarn guard`: no blocking findings; 2 warnings (agent-rules: `deploy.yml`, `release.yml` changed — reviewed, comment and release-step changes only).
- No integration test: no route, command, page or test file changed.

## Open problems / next steps

- First release after this lands: the owner follows `github-settings.md` section 7 steps 4–5; if the relabel is
  forgotten, release-please logs "There are untagged, merged release PRs outstanding" and opens no new release PR.
