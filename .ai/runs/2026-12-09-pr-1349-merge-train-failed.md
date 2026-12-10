# Run: PR #1349 after `merge-train-failed` (issue #1348)

- **Trigger:** cezar `vereino-pr` run `4ef1a7b0-fbc3-4167-adf9-aed6f4c698af`, 2026-12-09, skill `om-auto-fix-pr` — PR #1349 labelled `merge-train-failed`, required check `gate` failed.
- **Branch:** `chore/issue-1348-bump-runtime-deps-snyk` (worked on a detached HEAD at its origin tip `b5bf320ea`, pushed with `git push origin HEAD:<branch>`).
- **Duplicate guard:** no other queued or running run for #1349 or #1348.

## Findings

CI run `48166386786` on `b5bf320ea`:

1. **`gate` — failure, cause `yarn guard`, not the code.** `yarn verify` passed all 27 steps in CI. The next step, `yarn guard --base HEAD^1 --pr 1349`, blocked on the 9 findings the PR body already explains: 7 × `[new-dependency]` (the `undici`, `domutils` and `sanitize-html` keys in root `resolutions` that #1348 asks for) and 2 × `[new-lock-package]` (`@rolldown/binding-wasm32-wasi`, `napi-windows-process-start-time`, both from vite 8.4.1). Only the owner may add `guard-approved` (AGENTS.md → Never), so this run changes nothing about it. Once the owner adds the label, `gate` has to be rerun (the guard reads the PR labels when it runs).
2. **`image-smoke` — failure, classified as infra flake.** The Docker build's runner stage `RUN yarn workspaces focus @vereino/app --production` crashed in yarn's *Fetch step* with `Error: The 'onCancel' handler was attached after the promise settled.` (yarn 4.17.1 `got`/`p-cancelable`, raised from a `Timeout` callback, i.e. a network request timing out). The builder stage's full `yarn install` of the same lockfile in the same job succeeded. Locally, the runner stage's inputs (root and workspace `package.json`, `yarn.lock`, `.yarnrc.yml`, `scripts/link-framework-sources.mjs`) copied into a scratch directory gave `yarn workspaces focus @vereino/app --production` → `1463 packages were added to the project`, `Done with warnings`. No code fix; the new commit of this run reruns the job.
3. **Base:** `origin/main` (`1db860acd`) is already an ancestor of the PR head — no merge needed.
4. **Review comments:** none open besides the train's notice and the PR's own label rationale.

## Decisions

- No change to `package.json`, `yarn.lock` or the guard: a blocking guard finding is the owner's decision (`guard-approved`), never worked around.
- This run log is the only commit; pushing it starts a fresh CI run, which reruns `image-smoke`.

## Files changed

- `.ai/runs/2026-12-09-pr-1349-merge-train-failed.md` (this log)

## Open problems / next steps

- Owner: add `guard-approved` to #1349 if the 9 guard findings are acceptable, then rerun `gate`.
- If `image-smoke` fails again with the same yarn fetch crash, treat it as a recurring CI network problem (yarn fetch retries/timeout in the runner stage), not a problem of this PR.
