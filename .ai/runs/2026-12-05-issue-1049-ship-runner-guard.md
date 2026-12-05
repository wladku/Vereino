# Run: issue #1049 — ship the self-hosted runner guard through a public PR

- **Goal and trigger:** cezar task `3e3beee7` (workflow `quick-task`). Owner decision of 2026-12-05 on #1049: the fix prepared in the advisory's temporary private fork cannot be merged there (the `main` ruleset blocks it and private forks run no CI), so it ships as a normal public PR. Move the fork's branch into this repository, merge `main` in (no rebase), run the local gate and open a ready PR that `Closes #1049`, with no exploit details.
- **Spec / issue / branch:** no spec (CI hardening fix); #1049; pushed as `fix/self-hosted-runner-guard` (`git push origin HEAD:fix/self-hosted-runner-guard`), the branch name the owner gave.

## Steps

1. Duplicate guard: no earlier queued or running run for #1049.
2. Fetched the fork's `fix/self-hosted-runner-guard` (head `3bc8001e`, one commit on top of `f8aa814f`) and checked it out on a detached HEAD.
3. `git merge --no-ff --signoff origin/main`: one content conflict, `docs/ops/ci-runners.md` (capacity section). `main` had rewritten it for 12 slots and the new caps (#1039) and added the "Applies only after #1049" note; the fix had changed only the *Disk* bullet. Decision: keep `main`'s section and replace its last *Disk* sentence ("The Yarn cache stays in the runner user's home …") with the fix's ("Package caches do not persist …"), because the fix gives every job an empty `HOME`. `scripts/ci-runner-setup.sh` and `docs/ops/github-settings.md` merged cleanly; `bash -n` passes and no reference to the removed `~/.local/node` copy is left outside the line that deletes it.
4. `yarn verify` failed at `format:check`: the fix's `ci-runner-setup.test.mjs` had one test name in single quotes with an escaped apostrophe. `yarn format` changed it to double quotes (no other change); committed separately.
5. `yarn verify --from format:check` and `yarn guard` passed; pushed and opened the PR.

## Commands and results

- `yarn verify` (first run) — generate, typecheck, typecheck:packages, typecheck:qa, lint, secrets:check passed; `FAIL format:check`: `packages/app/scripts/__tests__/ci-runner-setup.test.mjs is not formatted (run yarn format)`.
- `yarn verify --from format:check` — all 19 remaining steps passed (incl. `ci-runners:check`, `test`, `test:scripts`, `build`); the new tests `the job-started hook admits only pushes and pull requests from the repository itself` and `another instance's hook names its own repository` ran (not skipped; `jq` is installed).
- `yarn guard` — compared with `f79b18dc`: no blocking findings.

## Files changed (beyond the merge)

- `packages/app/scripts/__tests__/ci-runner-setup.test.mjs` — formatting only.
- This run log.

## Open problems / next steps

- The PR adds or edits no integration test under `packages/app/.ai/qa/tests`; the change is covered by the node unit tests in `packages/app/scripts/__tests__/ci-runner-setup.test.mjs`.
- After the merge: close the advisory fork's PR and publish the advisory (owner). The runbook's "Applies only after #1049" note stays until the owner re-enables the self-hosted runners.
