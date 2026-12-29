# Run: PR #2062 — Renovate production dependencies (non-major), merge-train-failed

- **Trigger:** cezar `vereino-pr` run `02382dab`, 2026-12-28. PR #2062 (Renovate, no issue) carried `merge-train-failed`; required checks `gate` and `enterprise-overlay` failed.
- **Branch:** `renovate/production-dependencies-(non-major)`, worked on a detached HEAD at its origin tip `c718565bb`, pushed with `git push origin HEAD:<branch>` (no force, no rewrite). `main` was already contained (merge: "Already up to date").

## Steps

1. Duplicate guard: no other queued or running run for #2062.
2. `gate` failed in `yarn guard`: 5 blocking `[new-lock-package]` findings (`@vercel/cli-config`, `@vercel/cli-exec`, `xdg-app-paths`, `os-paths`, `xdg-portable`). Chain: `ai@^7.0.83` pins `@ai-sdk/gateway` 4.0.179 -> `@vercel/oidc` 6.0.4 (from 3.2.0) -> `@vercel/cli-config`/`cli-exec` -> xdg packages.
3. `enterprise-overlay` failed in `yarn licenses:check`: `argparse@3.0.5` is `PSF-2.0`. Chain: lock refresh moved `mammoth` (`^1.9.0`) 1.13.0 -> 1.13.1, which needs `argparse@^3.0.3`.
4. Fix for 3 without a licence exception: restored main's `mammoth@1.13.0` lock entry (inside the declared range, no `package.json` change) and ran `yarn install --mode=skip-build`; `argparse@^3` is pruned, `mammoth` resolves `argparse@~1.0.3` (MIT) again.
5. Finding 2 is left to the owner: only the owner adds `guard-approved`; holding `@vercel/oidc` back would mean holding `ai` back. Explained on the PR (comment 8139753749 and a follow-up).

## Results

- `yarn install --immutable --mode=skip-build`: passes.
- `yarn licenses:check`: "1598 production packages, every licence allowed."
- `yarn guard --base origin/main`: still Blocked (5 new-lock-package findings above) — owner decision.
- Integration tests not run: the change touches only `yarn.lock` (one in-range downgrade) and adds or edits no test.

## Open / next

- Owner: review the 5 new lock packages and add `guard-approved` (or close the PR). After that CI and the merge train can take the PR.
