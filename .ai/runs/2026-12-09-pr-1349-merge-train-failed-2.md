# Run: PR #1349 after `merge-train-failed`, third pass (issue #1348)

- **Trigger:** cezar `vereino-pr` run `f37d3192-f4cf-4975-b65c-a7c486662802`, 2026-12-09, skill `om-auto-fix-pr`. The task said `gate` and `image-smoke` failed, and asked for `main` to be merged in.
- **Branch:** `chore/issue-1348-bump-runtime-deps-snyk`. Worked on a detached HEAD at its origin tip `b494e421b` and pushed with `git push origin HEAD:<branch>`.
- **Duplicate guard:** the only other `vereino-pr` runs for #1349 (`4ef1a7b0`, `03c82a81`) and the issue run `ed967fa3` were `done`. None was queued or running.
- **Earlier passes:** `.ai/runs/2026-12-09-pr-1349-merge-train-failed.md` (run `4ef1a7b0`); run `03c82a81` pushed nothing.

## Findings

CI run `48182809149` on `b494e421b`:

1. **`gate`: still the guard, not the code.** `yarn guard` blocks on the same 9 findings the PR body explains: 7 new `resolutions` keys for `undici`/`domutils`/`sanitize-html`, plus `@rolldown/binding-wasm32-wasi` and `napi-windows-process-start-time` from vite 8.4.1. `guard-approved` is still missing. Only the owner can add it (AGENTS.md → Never).
2. **`image-smoke`: CI infrastructure, also red on `main`.** The rerun job (job `147890326054`, 02:53Z) built the image. Then the app container could not write its e-mail capture file (`EACCES: permission denied, open '/smoke-capture/email-capture.jsonl'`), and `scripts/smoke.mjs` failed `no-store` with `POST /api/auth/login 503`. `main` fails `image-smoke` in exactly the same way on `f05f749ea`, `266338283` and `1db860acd`; the last green run was `c74001a38`. Issue #1351 tracks this, with a comment that already names the EACCES symptom: rootless Docker on the self-hosted runners. `CI_SELF_HOSTED` was switched off at 04:30Z, so a fresh CI run uses `ubuntu-latest`, where `image-smoke` passes.
3. **Base:** `main` had moved on to `8a97f78cc` (#1319, #1346, #1318, #1316). The merge was clean. Those commits touch facilities UI, i18n and docs only, with no `package.json`, `yarn.lock` or `.yarnrc.yml`.

## Decisions

- I merged `main` because the task asked for it. The merge commit also gives the PR a fresh CI run on `ubuntu-latest`, so `image-smoke` is judged on a runner where it can pass.
- No change to dependencies, the lockfile or the guard. The blocking guard findings are the owner's decision.

## Commands and results

- `git merge --no-ff origin/main`: automatic merge, no conflicts (`356875ab7`).
- `yarn install --immutable && yarn verify`: `[verify] all 27 step(s) passed`.

## Files changed

- Merge of `main` (no PR-owned files touched)
- `.ai/runs/2026-12-09-pr-1349-merge-train-failed-2.md` (this log)

## Open problems / next steps

- Owner: add `guard-approved` to #1349 if the 9 findings are acceptable, then rerun `gate`.
- `image-smoke` on self-hosted runners: #1351.
