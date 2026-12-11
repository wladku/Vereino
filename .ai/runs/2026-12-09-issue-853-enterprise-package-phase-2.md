# Run: #853 — Enterprise package phase 2 (private repository skeleton)

- **Trigger:** cezar quick-task after the owner's decision and owner step of 2026-12-09 on #853 (private repository
  `wladku/vereino-enterprise` created, push access over SSH confirmed).
- **Spec:** `.ai/specs/2026-11-23-vereino-enterprise-package.md`, phase 2 (DD-E02, DD-E10, DD-E11, DD-E12).
- **Branches:** public `feat/issue-853-enterprise-package-phase-2` (this PR); private
  `wladku/vereino-enterprise` `feat/enterprise-package-skeleton` (its own PR there, never merged by the agent).

## Steps

1. Duplicate guard: no other queued or running run for #853.
2. Cloned the private repository into a scratch directory outside the public worktree, branched
   `feat/enterprise-package-skeleton`, and started the package from the public fixture
   `packages/app/.ai/qa/fixtures/enterprise-overlay/` (module `enterprise_demo` and its isolation inventory kept;
   manifest licence `SEE LICENSE IN LICENSE.md`). Added an EULA placeholder (proprietary, all rights reserved, marked as
   a placeholder for the lawyer's text), a README on the overlay build, an `AGENTS.md`, the offline Ed25519 signing
   script with unit tests (100 % line, branch and function coverage; key pairs generated in memory only), and one CI
   workflow (one job, no matrix, `cancel-in-progress`).
3. Proved the overlay locally on cezar-ws in a scratch clone of public `main` (`424a91ad5`):
   `node scripts/enterprise-overlay.mjs --ci` (lockfile check: only the workspace entry and the app dependency line),
   `yarn generate` (module `enterprise_demo` registered), `yarn typecheck`, `yarn licenses:check` (1530 production
   packages, every licence allowed), `yarn forbidden-packages:check --overlay`, `contracts:check`,
   `route-isolation:check` (1 route, 2 probes) and `i18n:check-hardcoded --strict` with
   `--modules-root ../enterprise/src/modules` — all exit 0. The signing script's tests also parse a signed key with
   the public `@vereino/core` `parseLicenceKey` (accepted).
4. `yarn verify` in the overlay shape failed at `forbidden-packages:check`: the gate step ran without `--overlay`, so it
   refused the overlay's own manifest and lockfile lines. Added `yarn verify --overlay` (this PR), which passes
   `--overlay` to that one step. The next run failed in `test:scripts`: the self-test "the repository itself neither
   installs nor imports a forbidden package" checked the overlaid tree in the public shape; it now uses the overlay
   mode only when `packages/enterprise/package.json` exists.
5. With both changes, `NEXT_PUBLIC_VEREINO_ENTERPRISE=true yarn verify --overlay` passed every step in the overlay
   shape (lint 197 s, unit tests including the Enterprise package's, `test:scripts`, the production build 82 s).
6. Public shape: `yarn test:scripts` (975 pass, 0 fail, `verify.mjs` and `check-forbidden-packages.mjs` at 100 %),
   `yarn forbidden-packages:check`, `yarn format:check`, `yarn spec-changelogs:check` pass.
7. Pushed the private branch and opened the private PR; opened this PR; reported on #853 without code excerpts.
8. First private CI run failed at the public `yarn install --immutable` (YN0028): the workflow had checked the
   package out into `packages/enterprise` before the install, so Yarn saw a new workspace (locally the copy came after
   the install). Fixed: checkout beside the tree, move into `packages/` after the install. Second run: install, overlay
   lockfile check and `yarn verify --overlay` up to `di-commands:check` pass on GitHub; it stops at
   `forbidden-packages:check` as expected until this PR is on `main`.

## Decisions

- `--overlay` is an explicit flag of `yarn verify`, not derived from `NEXT_PUBLIC_VEREINO_ENTERPRISE`: the public gate
  keeps checking the public shape unless a caller asks; only the private CI passes it.
- The private CI does not run ENT-TEST-03 (Playwright, production build, database): it spends paid minutes, and the
  public `enterprise-overlay` job runs it with the same demo module on every public PR.
- No signing key, token or secret was generated or committed (owner steps). The CI uses no secret: it reads the public
  repository anonymously and the private one with the job's own token.

## Files changed (public)

- `scripts/verify.mjs`, `packages/app/scripts/__tests__/verify.test.mjs` — `--overlay`.
- `packages/app/scripts/__tests__/check-forbidden-packages.test.mjs` — self-test in the overlay shape.
- `CONTRIBUTING.md` — `yarn verify --overlay` in *Vereino Enterprise*.
- `.ai/specs/changelog/2026-11-23-vereino-enterprise-package/2026-12-09-issue-853-phase-2-private-repository.md`.

## Open problems / next steps

- The private CI's `yarn verify --overlay` passes only once this PR is on public `main` (until then the old gate
  ignores the flag and fails at `forbidden-packages:check`).
- Owner steps left for the phase 2 exit gate: the production Ed25519 signing pair (its public key added to
  `foundation/lib/licence-public-keys.ts` in a public PR), the read-only `ENTERPRISE_REF` build token and the staging
  overlay image showing the demo feature for one staging tenant; the EULA text by the lawyer.
