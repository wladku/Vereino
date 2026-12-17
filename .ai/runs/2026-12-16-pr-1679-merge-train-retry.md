# Run: PR #1679 — merge train failure (issue #1676)

- **Trigger:** Cezar run `b4933b74-2bb2-4167-9ddb-62e20e2ef2a5` (`om-auto-fix-pr`, workflow `vereino-pr`): PR #1679 labelled `merge-train-failed`, `mergeStateStatus` BLOCKED.
- **PR:** https://github.com/wladku/Vereino/pull/1679 — **Issue:** https://github.com/wladku/Vereino/issues/1676
- **Branch:** `fix/issue-1676-public-groups-youngest-first` (worked on a detached HEAD, pushed with `git push origin HEAD:<branch>`).

## Goal

Find why the merge train failed on #1679 and make the PR trainable again.

## Steps

1. Duplicate guard: no other queued or running run for #1679.
2. `merge-train/verdict` on head `a301a39f7` = failure, "broke a batch on its own: push a new commit", target the batch commit `50ad588` (`Merge-Train-Base: cb47db3c8`).
3. CI run 49900349907 on `merge-train/batch`: integration shards 3–9, browser-smoke, perf, image-smoke, vps-smoke and enterprise-overlay all failed before any test ran, while pulling images from Docker Hub: `(HTTP code 401) unexpected - authentication required - incorrect username or password` and `429 Too Many Requests: too many failed login attempts for username or IP address` (`pgvector/pgvector`, `node`). The CI workflows do not log in to Docker Hub, so this is a Docker Hub / GitHub runner incident. The `main` CI runs of 19:38 and 20:43 UTC failed in the same jobs the same way. Nothing in the PR caused it.
4. Merged `origin/main` (base advanced from `c0e8b84d7` to `cb47db3c8`) into the PR head: no conflicts; `main` touched other `enrolment` files (sign-up form route, directory, i18n), none of the PR's.
5. Local checks after the merge (below), then pushed the merge commit so the train takes the PR again.

## Decisions

- No code change: the failure is infrastructure. The verdict asks for a new commit; the merge of `main` is that commit and also refreshes the PR against the current base.

## Commands and results

- `yarn generate` — ok; `yarn typecheck` — ok.
- `yarn workspace @vereino/core test` — pass, 100 % coverage.
- `npx jest src/modules/enrolment/lib/__tests__/finder-order.test.ts` — 1 passed.
- `yarn test:integration:vereino --filter ISSUE-1676` — 1 passed (1.8 m).
- `yarn guard` — no blocking findings.

## Open problems

- If Docker Hub pulls on GitHub runners keep failing, every train batch and `main` CI fails the same way; that needs the owner (registry mirror or Docker Hub credentials), not a PR change.
