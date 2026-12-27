# Contributing to Vereino

Thank you for helping. Vereino is a club management application with publicly available source code, licensed under FSL-1.1-ALv2 (earlier versions AGPL-3.0-only and MIT, see `NOTICE`), built on [Open Mercato](https://www.openmercato.com/). This guide says how to set up the repository, how a change travels from an idea to `main`, and which dependencies and platform files need special care.

The engineering reference is [`.ai/specs/2026-10-21-engineering-standards-and-patterns.md`](.ai/specs/2026-10-21-engineering-standards-and-patterns.md) (standards S1–S19). The binding rules for every contributor — people and coding agents alike — are in [`AGENTS.md`](AGENTS.md); the delivery process is in [`SDLC.md`](SDLC.md). This page summarises them; when they disagree, those files win.

By taking part you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md). To report a vulnerability, do **not** open an issue: follow [`SECURITY.md`](SECURITY.md).

## Local setup

Requirements: Node.js 24 or newer (`.nvmrc`), Yarn 4 through Corepack (the exact version is pinned in `package.json` → `packageManager`), and Docker for the local PostgreSQL and Redis.

```
corepack enable
yarn setup          # install, .env, Docker services, generate, migrate, initialize, yarn dev
```

`yarn setup` checks every step before it runs it, so you can repeat it at any time. When it ends with `yarn dev`, open `http://localhost:3000/login` and sign in with the superadmin e-mail and password that the `initialize` step printed in its *Users created* box (the first page takes a while to compile). The superadmin then needs a second-factor code sent by e-mail: a local setup has no e-mail provider, so the `.env` that `yarn setup` creates turns on `OM_TEST_MODE=1`, which writes every e-mail to `packages/app/.mercato/email-capture.jsonl` instead of sending it (the `env` step prints the path). Read the code in a second terminal with **`yarn dev:mail`** (the newest captured e-mail; `--to <address>` and `--count <n>` narrow it). `OM_TEST_MODE` is for local runs only: never set it on a deployment, where the app refuses to start with it (Railway). The ports `3000`, `5432` (PostgreSQL) and `6379` (Redis) must be free; change `POSTGRES_PORT` and `DATABASE_URL` in `packages/app/.env` when another PostgreSQL already uses `5432`.

**Linux and WSL2: raise the file-watch limits first.** The dev server runs on Turbopack, which needs higher inotify limits than most distributions set. Run `node packages/app/scripts/fix-wsl-inotify.mjs` once before `yarn setup` (it needs no installed dependencies, asks for `sudo` and keeps the limits after a reboot; later it is also `yarn dev:fix-wsl-watchers`). When the limits are still too low, `yarn dev` (and therefore the last step of `yarn setup`) stops with "Linux file-watch limits are too low for Turbopack" and prints the `sudo sysctl` commands; there is no webpack fallback (#808). Raise the limits and run `yarn dev` again: the completed setup steps are not repeated.

A timed clean-clone run of these steps is recorded in [`docs/ops/clean-clone-setup.md`](docs/ops/clean-clone-setup.md) (ENG-TEST-19).

The manual steps and options are in the [README](README.md#getting-started). The repository is a Yarn workspace monorepo: the Open Mercato application lives in `packages/app`, and the shared packages `@vereino/core`, `@vereino/db` and `@vereino/ui` in `packages/core`, `packages/db` and `packages/ui` (see the README's *Monorepo* section for what may import what).

Recommended VS Code extensions are listed in [`.vscode/extensions.json`](.vscode/extensions.json); VS Code offers to install them when you open the folder.

## How a change gets to `main`

1. **Find or file an issue.** Use the bug or feature template under *New issue*. One issue is one change.
2. **Spec first for new capability.** A new capability, a database schema, an API contract, work across modules or work in several phases starts with a spec in `.ai/specs/YYYY-MM-DD-slug.md` (search `.ai/specs/`, `implemented/` and `archive/` for a covering one first and update it instead). Bug fixes, small fixes, documentation, dependency updates and isolated refactors go straight to code. See `AGENTS.md` → *Three-Axis Context Assembler*, Axis 3.
3. **Branch.** Work on `<type>/<kebab-slug>` from `main` — `feat`, `fix`, `docs`, `chore`, `refactor`, `test`, `ci`, `build` or `perf`; for an issue, `<type>/issue-<number>-<slug>`. Never commit to `main`.
4. **Ask first** before you add a dependency, a migration, a new module, or change a public contract (route, schema, event payload, CLI, configuration): say so on the issue and wait for a maintainer. Contract changes follow [`BACKWARD_COMPATIBILITY.md`](BACKWARD_COMPATIBILITY.md).
5. **Commit** with a signed-off [Conventional Commits](https://www.conventionalcommits.org/) message (below).
6. **Run the gate** (`yarn verify`) and the integration tests your change touches.
7. **Open one pull request per change** against `main`. Its title is a Conventional Commits subject, because the squash commit takes it; its description follows [the template](.github/PULL_REQUEST_TEMPLATE.md).
8. **Review and merge.** After the required checks are green and a maintainer approved, the merge train updates the pull request from `main` and squash-merges it, one pull request at a time. Do not merge `main` into an open pull request only to refresh it or to rerun CI, and do not merge by hand while the train runs: fix real failures and conflicts on your branch and push (`SDLC.md` → *Validation gate*).

### Commits and the DCO

Every commit message has the form `type(scope): subject` in English, imperative, with a subject of at most 72 characters (S1.3):

- **Types:** `feat`, `fix`, `docs`, `chore`, `refactor`, `test`, `ci`, `build`, `perf`, `revert`.
- **Scopes:** a Vereino module id (`club_core`, `people`, `groups`, `activities`, `communication`, `payments`, `facilities`, …), a package (`core`, `db`, `ui`), or `spec`, `ai`, `ci`, `deps`, `ops`, `compliance`, `i18n`, `monorepo`.
- **Breaking change** to a contract surface: `type(scope)!: subject` and a `BREAKING CHANGE:` footer.

Every commit is signed off under the [Developer Certificate of Origin](https://developercertificate.org/): commit with `git commit -s`, which adds `Signed-off-by: Your Name <you@example.com>`. The sign-off states that you wrote the change, or have the right to submit it, under the project's licence, FSL-1.1-ALv2. Before the first outside contribution is merged, contributors will also sign a contributor licence agreement (CLA, D-035, #648), so the owner can offer the code under a commercial licence as well. No `DCO` check is required on `main` (owner decision on #576; the CLA covers outside contributions), but reviewers ask for the sign-off; to add a missing one, `git commit --amend -s` (last commit) or `git rebase --signoff main` on your own branch, then push.

### The gate

```
yarn verify             # the only gate: the same steps run locally and in CI
yarn verify --list      # the steps
yarn verify --from lint # resume from a step after a fix
```

`yarn verify` runs code generation, type checks, lint, formatting, the design-system, i18n, contract, lesson and spec-changelog checks, unit tests with their coverage thresholds, tooling tests and the production build, and stops at the first failure. Do not replace it with single scripts. `yarn format` fixes formatting of Vereino-owned files.

Routes, commands, subscribers and pages are covered by integration tests (Playwright against a Testcontainers PostgreSQL and a production build):

```
yarn test:integration:vereino --filter <TEST-ID>
```

New or changed pure logic (`packages/app/src/modules/<id>/lib/**`, `packages/core|db|ui/src/**`, the Vereino tooling scripts) ships with unit tests that keep line, branch and function coverage at 100 %. Never lower a threshold, exclude a file or add a coverage-ignore comment to pass.

### Definition of done

A pull request is done when the required checks are green; the governing spec is updated (a changelog file in `.ai/specs/changelog/`, acceptance checkbox); lessons learned are recorded in `.ai/lessons/`; UI changes carry screenshots (both locales, 375 px, light and dark); this guide or a runbook is updated when tooling or operations change; and no `TODO` is left without an issue link (`TODO(#123)`). Work produced by an AI agent also commits its run log in `.ai/runs/` and needs an approving review from a human maintainer.

UI text lives only in the i18n catalogs; every Vereino module ships `i18n/en.json` and `i18n/pl.json`. Repository language is English.

## Review and governance

Vereino has two maintainers with equal merge rights: Władek Kuć (product owner, [@wladku](https://github.com/wladku)) and Kacper (technology). When they disagree, the product owner decides. Paths listed in [`.github/CODEOWNERS`](.github/CODEOWNERS) — payments, people, migrations, access control, encryption, setup, CI, deployment, `SECURITY.md` and the compliance documents — need the approval of a maintainer who is not the author (S1.5). A maintainer may merge an own pull request outside those paths after the required checks pass.

## Pinned and overridden dependencies

Dependency versions follow the pin rules P1–P6 of the engineering standards: the Open Mercato platform and the packages it is coupled to are pinned exactly and move only together in a platform upgrade run; every other dependency uses a caret range, and `yarn.lock` is the exact pin (`yarn install --immutable` in CI). A new pin or override needs a row in the matching table below in the same pull request; a pin missing from these tables fails review.

### Root `resolutions` (P4)

`resolutions` exist only to force a single copy or a security fix.

| Package | Forced version | Pulled in by | Reason | Remove when |
|---|---|---|---|---|
| `lodash` | 4.18.1 | `react-big-calendar`, `archiver-utils` | Inherited from the Open Mercato application scaffold (0.9.0, still set in 0.10.1): one patched copy for every transitive user. | A platform upgrade run finds the scaffold no longer sets it and every dependent accepts ≥ 4.18.1 without it (`yarn why lodash`). |
| `lodash-es` | 4.18.1 | `react-big-calendar` | Same as `lodash`: inherited from the scaffold, keeps the ES-module build on the same patched release. | Together with `lodash`. |
| `zod` | 4.6.7 | `@open-mercato/core` (`^4.6.6` since 0.10.1), `@open-mercato/search`, `@modelcontextprotocol/sdk`, the app | Single copy: the platform's validators and the app's schemas must be the same Zod instance, or schema composition and `instanceof` checks break (P2). Inherited from the scaffold at 4.4.3; raised under P6 to 4.6.7 (#454, owner approval 2026-11-22) for GHSA-mrhx-c7xc-m3w5, fixed in 4.6.6; the 0.10.1 scaffold sets 4.6.6, so 4.6.7 stays. | Never on its own; it moves with a platform upgrade (P1/P2), or under P6 for an advisory. |
| `handlebars` | 4.7.10 | `eslint-plugin-boundaries` 7.2.0, `@boundaries/elements` 3.1.1, `ts-jest` | Security fix: 4.7.9, pinned exactly by the boundaries packages, has two critical advisories (GHSA-8r5x-fm3f-whwj, GHSA-p8wg-vrv2-v86f); commit `6fae5849`. | `eslint-plugin-boundaries` and `@boundaries/elements` release a version that depends on ≥ 4.7.10. |
| `node-forge` | 1.4.4 | `@parse/node-apn` 6.5.0 (exact `1.3.1`), via `@open-mercato/channel-apns` | Security fix (#454): 1.3.1 has 13 high advisories (signature forgery, certificate-chain bypass, DoS), fixed after 1.4.0. `@parse/node-apn` 8.x itself depends on 1.4.2, so the 1.4 line is API-compatible. The 0.10.1 scaffold forces 1.4.1 for the same reason; Renovate raised ours to 1.4.4 (#1019). | `@open-mercato/channel-apns` moves to a `@parse/node-apn` release that depends on ≥ 1.4.1. |

### Open `yarn npm audit` advisories

`yarn npm audit --all --recursive` may report only the advisories listed here; any other high or critical entry is a bug. Each row says why it stays and when it goes. Triaged on #1062 (2026-12-02); the same pass refreshed `engine.io` 6.6.13, `socket.io-adapter` 2.5.9, `ws` 8.23.0, `websocket-driver` 0.8.1 and `glob` 13.0.7 in `yarn.lock`, within their dependents' ranges.

| Package | Severity | Pulled in by | Why it stays | Goes when |
|---|---|---|---|---|
| `cross-spawn` 7.0.6 | critical (1250823) | `@open-mercato/cli`, `@modelcontextprotocol/sdk`, the app (`^7.0.6`) | Waits for the 5-day age gate: the fix, 7.1.0 (2026-11-28), is the first release in two years, so the supply-chain cooldown is kept instead of `--no-time-gate`. The flaw is command injection when spawning `.bat`/`.cmd` files on Windows only; Vereino builds, tests and runs on Linux. | Renovate's lock-file maintenance (or `yarn up -R cross-spawn`) after 2026-12-04 takes 7.1.x; `^7.0.6` already allows it. |
| `tar` 7.5.24 | high (16) and moderate (1251113) | `node-gyp` 13.1.0 (`^7.5.7`, latest release) via `@datadog/pprof`, `@newrelic/*`, `@parcel/watcher` | Waits for upstream: every fix is in tar 8 only, and node-gyp has not moved yet ([nodejs/node-gyp#3395](https://github.com/nodejs/node-gyp/issues/3395), [#3396](https://github.com/nodejs/node-gyp/pull/3396)). Accepted risk meanwhile: node-gyp runs only at install time, to extract Node.js header archives downloaded from nodejs.org over HTTPS; no Vereino code extracts tar archives. | node-gyp releases with tar ≥ 8.0.2. |
| `glob` 10.5.0, 13.0.7 | moderate (1250742, 1250818) | `archiver-utils` (`^10`), `test-exclude`, `jest`, `react-email` | Accepted: patterns and `ignore` lists come from code or config, never from a user, and no caller passes an `AbortSignal`. | The dependents take glob ≥ 14.0.6. |
| `minimatch` 9.0.9, 10.2.6 | moderate (1244623, 1251034) | `glob`, `@typescript-eslint/typescript-estree`, `@ts-morph/common`, `test-exclude` | Accepted: build and test tooling with repository-authored patterns; no request input reaches it. | The dependents take minimatch ≥ 11.0.8. |
| `uuid` 9.0.1 | moderate (1119441) | `google-gax` 4.6.1 via `firebase-admin` (`@open-mercato/channel-fcm`) | Not reachable: the flaw needs a `buf` argument to v3/v5/v6; google-gax calls only `v4()` without one (`build/src/util.js`). | `firebase-admin` moves to a google-gax with uuid ≥ 11.1.1. |

### Exact versions in workspace manifests (P1, P2)

| Package | Version | Workspaces | Rule and reason | Moves when |
|---|---|---|---|---|
| `@open-mercato/*` (every package) | 0.11.0 | `app` (dependencies), `ui` (dev and peer: `shared`, `ui`) | P1: the platform is pinned exactly and every package has the same version. | Only in an upgrade run on `chore/upgrade-open-mercato-<version>` that follows the matching `om-auto-upgrade` skill. Renovate never touches it. |
| `next`, `eslint-config-next` | 16.4.6 | `app` | P2: pinned exactly; the 0.9.0 scaffold pinned 16.3.6 (the 0.10.1 and 0.11.0 scaffolds pin `next` 16.4.5 and `eslint-config-next` 16.4.1, both older than ours), raised under P6 to 16.4.6 (#454, owner approval 2026-11-22) for two critical RCE and two high advisories fixed only after 16.4.0. | With a P1 upgrade, or under P6 for an advisory. |
| `react`, `react-dom` | 19.2.8 | `app`; `ui` (dev and peer) | P2: scaffold pin; `@vereino/ui` declares the same version as a peer so only one React is installed. |
| `react-is` | 19.2.8 | `app`; `ui` (dev) | Scaffold pin since 0.10.1: `@open-mercato/ui` 0.10.1 (through `recharts`) asks the app for it as a peer; same version as React. | With React. | With a P1 upgrade. |
| `@mikro-orm/core`, `@mikro-orm/decorators`, `@mikro-orm/postgresql` | 7.2.5 | `app`; `db` (dev and peer) | P2: platform-coupled ORM; entity metadata and migrations must match the platform's copy. `@mikro-orm/migrations` keeps `^7.1.14` and resolves to the same release through `yarn.lock`. | With a P1 upgrade. |
| `pg` | 8.23.0 | `app` | P2: scaffold pin of the PostgreSQL driver used by MikroORM. | With a P1 upgrade. |
| `date-fns` | 4.4.0 | `app`, `core` | P2: scaffold pin; `@vereino/core` uses the same version so date logic has one copy. | With a P1 upgrade. |
| `awilix` (`^13.0.5`), `zod` (`^4.6.7`) | caret in the manifest | `app` | P2: platform-coupled; the caret range is held by `yarn.lock` and, for `zod`, the root resolution. Renovate ignores them. | With a P1 upgrade. |
| `storybook`, `@storybook/addon-a11y`, `@storybook/addon-docs`, `@storybook/addon-themes`, `@storybook/react-vite` | 10.6.2 | `ui` (dev) | Storybook packages must be the same version as each other; an exact pin keeps the set consistent. | Together, as one update. |
| `vite` | 8.3.4 | `ui` (dev) | Pinned with the Storybook set it builds. | With the Storybook set. |
| `@tailwindcss/vite` | 4.3.3 | `ui` (dev) | Matches the Tailwind CSS release the app resolves (4.3.3), so Storybook renders the same styles. | With the app's Tailwind CSS. |

### Other pins

| What | Where | Pin | Reason |
|---|---|---|---|
| Yarn | root `package.json` → `packageManager` | 4.17.1 with hash | Same package manager for everyone through Corepack. |
| Node.js | `.nvmrc`, `engines`, root `preinstall` guard | ≥ 24 | Runtime baseline of the platform. |
| Package age gate | `.yarnrc.yml` → `npmMinimalAgeGate: 5d` | 5 days, `@open-mercato/*` preapproved | Supply-chain cooldown (P5); `--no-time-gate` only for a security fix, named in the pull request. |
| GitHub Actions | `.github/workflows/*.yml` | full commit SHA | Third-party actions are pinned by SHA (S14.2). |

## Vereino Enterprise

Vereino Enterprise (D-035) is a separate commercial package, `@vereino/enterprise`, kept in a private repository and
switched on per tenant by a licence key (`.ai/specs/2026-11-23-vereino-enterprise-package.md`). **Contributors need
nothing for it**: clone, `yarn install --immutable`, `yarn dev` and `yarn verify` work exactly as before, and no public
file may import the package (`yarn forbidden-packages:check`). Only an overlay build (the shared cloud's image, and the CI
job `enterprise-overlay` with the public fixture `packages/app/.ai/qa/fixtures/enterprise-overlay/`) copies a package
into `packages/enterprise` (gitignored), runs `node scripts/enterprise-overlay.mjs` and builds with
`NEXT_PUBLIC_VEREINO_ENTERPRISE=true`. Never commit `packages/enterprise/`, the patched `packages/app/package.json` or
`yarn.lock` of an overlay; `git checkout packages/app/package.json yarn.lock` and removing `packages/enterprise` and
`packages/node_modules` return a working copy to the public shape. In an overlaid tree the gate is `yarn verify --overlay`
(it passes `--overlay` to `forbidden-packages:check`, which then accepts the overlay's manifest and lockfile lines); only
the private repository's CI runs it.

## Local patches to platform files

Everything in `packages/app` outside the Vereino modules (`packages/app/src/modules/<id>/` for the ids in `packages/app/vereino-modules.json`), the integration tests and the Vereino scripts is *platform-owned*: it comes from the Open Mercato scaffold (0.9.0, upgraded to the 0.10.1 scaffold in #498 and to the 0.11.0 scaffold in #1930) and changes only in a platform upgrade or as a recorded local patch (S3.1). The table below is the live list as of 2026-12-27. Every platform upgrade run re-applies and re-checks each row; a new patch needs a row here in the same pull request (and, when it is not planned in S3.1, a changelog entry for the engineering standards spec first). Never edit `node_modules/@open-mercato/*` or `.mercato/generated/**`. A patch that works around a platform defect also gets its record in `.ai/upstream/` (SDLC.md "Reporting to Open Mercato"). Every upgrade run checks those records and drops the patches whose fix has shipped.

| Platform-owned file | Local patch | Rule / origin |
|---|---|---|
| `packages/app/package.json` | Vereino scripts (`format`, `format:check`, `contracts:check`, `typecheck:qa`, `test:scripts`, `test:integration:vereino`, `glossary:check`, `qa-texts:check`, `di-commands:check`, …) and development tools; `@open-mercato/enterprise` removed from `dependencies` (commercial licence; `yarn forbidden-packages:check` keeps it out) | S2.1; ADR-023, ENG-Q-10, #466 |
| `packages/app/scripts/i18n-check-hardcoded.mjs` | `--strict` mode for Vereino module paths; `--modules-root <dir>` checks the modules of another package (the private Enterprise CI) | S2.4; enterprise package spec phase 1b, #713 |
| `packages/app/eslint.config.mjs` | Vereino-path rules, package boundaries, re-enabled React rules | S3.10, ADR-018 |
| `packages/app/jest.config.cjs` | 100 % coverage thresholds for the `lib/` folders of the listed Vereino modules; `react` mapped to the app's single copy so `@vereino/ui` components render in tests | S13.6 |
| `packages/app/scripts/dev-runtime-supervisor.mjs` | Exposes `appendDiagnosticLine`, which `scripts/dev.mjs` calls while a banner recovery action runs; without it `yarn dev` exits with a `TypeError` | S3.1; lesson `dev-runtime-recovery-action-crash` |
| `packages/app/next.config.ts` | `transpilePackages` for `@vereino/*`; `Referrer-Policy: no-referrer` (and `Cache-Control: no-store`) on the token pages and APIs: declaration links, booking request confirmation, rental cancellation; S8.4 headers: `Strict-Transport-Security` (production only), `Permissions-Policy`, and `Cache-Control: private, no-store` on `/api/*` requests carrying the `auth_token` or `session_token` cookie, an `Authorization` header or `x-api-key`; `proxyClientMaxBodySize` sized to the attachment limit; `@vereino/enterprise` in `transpilePackages` only with `NEXT_PUBLIC_VEREINO_ENTERPRISE=true`, between `// enterprise-switch:start` and `:end`. The CSP itself is the platform's since 0.10.1 (nonce-based, no `'unsafe-eval'` in production), so the #463 CSP patch was dropped in #498; the 0.11.0 sandboxed file route list and guided-tour frame ancestors are the platform's, with Vereino's training outline file route added to the sandboxed list | Monorepo; #192, #125, #286; S8.4, #463, #744; #498; DD-E03, #713; #1930 |
| `packages/app/src/proxy.ts` | Also matches `/api/*`: refuses a cookie-authenticated cross-site API mutation with `403` (`crossSiteApiVerdict` of `@vereino/core`) before the platform dispatcher; pages keep the platform's per-request CSP nonce (0.10.1) and, since 0.11.0, its request gates and guided-tour frame ancestors; the Radix Select viewport style hash stays until the platform passes the nonce (open-mercato#11530) | S8.9, ENG-Q-11, #744; #498; #1930 |
| `packages/app/scripts/dev.mjs` | No fallback to `next dev --webpack` on low Linux inotify limits: `yarn dev` stops and names `yarn dev:fix-wsl-watchers` (the app does not compile under webpack) | #808 |
| `packages/app/src/instrumentation-client.ts` | Added: `z.config({ jitless: true })` in the browser, so zod's eval probe raises no violation under the CSP without `'unsafe-eval'` | S8.4, #463; lesson `csp-without-unsafe-eval-needs-zod-jitless` |
| `packages/app/src/app/api/[...slug]/route.ts` | After authorization (and the rate limits), an optional request guard registered in DI (`apiRequestGuard`) may refuse an authenticated request; `pilot_register` registers it only while `VEREINO_PILOT_LAPSE_RULE=on` (403 `club_access_lapsed` for users without `club_admin` of a club made read-only by its lapsed pilot; sign-in, session and own-profile routes stay open). Its presence is read once per process. Re-applied on the 0.11.0 catch-all (request scope, admission and interceptors), with the request's own container | owner decision 2026-12-02 on #1027 (option A); #1930 |
| `packages/app/src/app/api/[...slug]/route.ts` | The 0.11.0 session-mutation check (`isCrossOriginSessionMutation`, which also refuses same-site requests and cookie requests with a bearer token) refuses only what Vereino's `crossSiteApiVerdict` refuses too, so club subdomains of the instance, bearer and webhook requests keep passing | S8.9, ENG-Q-11 (owner decision on #744); #1930 |
| `packages/app/src/app/api/[...slug]/route.ts` | The per-route `metadata.rateLimit` takes its limiter from the foundation (`sessionlessRateLimiter`: the enabled test limiter for an integration request that opts in with `x-om-test-rate-limit: on`, else the platform one) and logs an unresolved client address behind a proxy (`noteClientAddress`) | S8.6, #738 |
| `packages/app/src/app/api/auth/login/route.ts` | Since 0.11.0 after the platform's request admission (`admitRequest`): sign-in runs behind Vereino's per-account limit (`withAccountEmailLimit`, 10 per 15 minutes per address from any client); Vereino also adds `src/app/api/auth/reset/route.ts`, the same wrapper for password-reset requests (3 per hour per address) | S8.6, #738 |
| `packages/app/src/instrumentation.ts` | Boot check of the required variables (`scripts/vereino-boot-env.mjs`) and its warnings; starts the watch of the rate limiter's Redis store (`watchRateLimitStore`); refuses to start when the Enterprise build switch, the installed `@vereino/enterprise` and the generated module registry disagree; the 0.11.0 scaffold's Enterprise maintenance import is removed (no `@open-mercato/enterprise`) | S8.10, #462; #738; DD-E03, #713; #1930 |
| `packages/app/src/modules.ts` | Registers the Vereino modules (`{ id, from: '@app' }`); the scaffold's `OM_ENABLE_ENTERPRISE_MODULES*` blocks removed with the enterprise package; the Vereino Enterprise switch: `@vereino/enterprise` modules only with `NEXT_PUBLIC_VEREINO_ENTERPRISE=true`, between `// enterprise-switch:start` and `:end` (the generator parses this file statically; lesson `modules-ts-is-parsed-statically`) | `AGENTS.md`; #466; DD-E03, #713 |
| `packages/app/tsconfig.json` | Excludes the Enterprise fixture package `.ai/qa/fixtures/enterprise-overlay/**`, compiled only in the overlay shape | DD-E11, #713 |
| `packages/app/src/modules/agent_examples/` | Deleted: the scaffold example imported `@open-mercato/enterprise` (the only import, spike #448) | ENG-Q-10, #466 |
| `packages/app/.env.example` | The `OM_ENABLE_ENTERPRISE_MODULES*` switches replaced by a note that the package is not installed | #466 |
| `packages/app/src/app/globals.css` | `@source` for `@vereino/ui` and for an overlaid `@vereino/enterprise` (scans nothing when the package is absent); sign-in page body rule; focus ring for the coordinator calendar's scroll regions; 44 px hit area of the toast's dismiss button | Monorepo; #261, #248, #491; DD-E03, #713 |
| `packages/app/src/app/(backend)/backend/layout.tsx` | Club logo and club time zone from the optional `clubCoreSettings` service; `ClubTimeZone` and `PlatformA11yRepairs` (starts the AppShell link names with their visible text — the `CrudForm` label repair and the `SidebarNavBadges` bridge went with 0.10.1, #498, the search box, breadcrumb and `LookupSelect` repairs with 0.11.0, #1930); the Vereino mark without a club logo; `DEMO_MODE` defaults to off; 0.11.0 request scope, staff server auth and tenant branding kept | #29, #231, #260, #485, #497, #498, #1930 |
| `packages/app/src/app/(frontend)/layout.tsx` | Mounts `PlatformA11yRepairs` on the member, public and portal pages too | #497 |
| `packages/app/src/app/(backend)/backend/[...slug]/page.tsx`, `packages/app/src/app/(frontend)/[...slug]/page.tsx` | The access-denied state offers the dashboard (backend) or the member interface (frontend) and signing out (`AccessDeniedActions`) instead of one link to `/` | #497 |
| `packages/app/src/app/(backend)/backend/page.tsx` | `BackendGreeting` above the platform dashboard | #260 |
| `packages/app/src/app/page.tsx` | `/` leads a guest to the published club page of `VEREINO_HOME_CLUB_SLUG`, else to `/login`; never to `/start` | #485 |
| `packages/app/src/app/layout.tsx`, `packages/app/src/lib/metadata.ts`, `packages/app/src/app/(frontend)/[...slug]/page.tsx` | Tab titles "Vereino" / "{page} — Vereino", club pages "{club} — {page}"; Vereino mark as the icon; `PasswordPolicyBridge` hands the app-owned password policy to the platform forms | #485, #779 |
| `packages/app/src/app/login/page.tsx` | Club header above the platform sign-in form; Vereino page title (absolute, outside the root template) | #261, #485 |
| `packages/app/src/app/start/page.tsx`, `packages/app/src/components/DemoFeedbackWidget.tsx` | Design tokens instead of hard-coded sizes and colours; `/start` answers 404 in production | `ds:check`; #485 |
| `packages/app/src/components/BackendHeaderChrome.tsx` | "Member interface" link for staff linked to a person; organization scope seeded from cookies before the first render; token width | #260, #334 |
| `packages/app/src/components/OrganizationSwitcher.tsx` | Announces scope changes through `organizationScopeSeed` (`@vereino/ui`) so admin lists load once | #334; lesson `admin-lists-load-once-scope-seed` |
| `packages/app/src/bootstrap-common.ts` | Registers the platform's notification types without the `email` channel (`withoutEmailChannel`): the `foundation` dispatch sends Vereino's e-mails | `.ai/upstream/` record `auth-notification-types-extra-emails` (open-mercato#12483) |
| `packages/app/src/components/AppProviders.tsx` | Mounts `PlatformFlashTranslator`, which shows the platform's English-only toasts (access denied, session expired) in the page language until Open Mercato translates them | #483; epic #479 owner decision 7 |
| `packages/app/src/components/ClientBootstrap.tsx` | A `member` profile: `/club` pages load translations, injection and the `payments` client registries; the `login` profile loads translations and injection, so the `auth.login:form` spot shows the social sign-in buttons | S4.3; #32, #110, #566 |
| `packages/app/src/i18n/{en,pl,de,es,ko}.json` | Vereino brand for the app shell, sign-in page and tab titles; dashboard empty state; `vereino.*` keys of the platform-owned components above (`vereino.flash.*`: the translated platform toasts); since 0.10.1 the platform's `ui.auth.accessDenied.*` and `ui.auth.sessionExpired` carry the same wording | #260, #261, #483, #485, #498 |
| `packages/app/public/open-mercato.svg` | The Vereino mark in place of the platform logo: a copy of `public/vereino-mark.svg` in the `--primary` token colours | #261, #485 |
| `packages/app/public/file.svg`, `globe.svg`, `window.svg` | Removed: unused scaffold images with colours outside the tokens | #485 |
| `@open-mercato/channel-resend` 0.11.0 (`.yarn/patches/@open-mercato-channel-resend-npm-0.11.0-*.patch`, a `patch:` entry in the root `resolutions`; the `Dockerfile` copies `.yarn/patches` before each install) | `lib/adapter.ts` keeps the operator address of an instance-key send but the caller's display name (else the operator sender's own), so club e-mails show `"<club> via Vereino" <noreply@…>` again; `lib/credentials.ts` accepts `Name <address>` as the sender and checks only the address. The resolution names one version: an upgrade re-creates the patch (`yarn patch`) or drops it once upstream ships the change; `resend-operator-sender.test.ts` (foundation) fails while it is missing | #1932 (owner default of 2026-12-24, option 2a); `.ai/upstream/` record `operator-sender-drops-display-name` |
| `packages/app/scripts/ds-check.mjs` | Also scans `public/*.svg` for colours outside the design tokens (`scripts/vereino-svg-tokens.mjs`) | #485 |
| `packages/app/.ds-check-ignore` | Bounded baseline of scaffold styling that `ds:check` accepts in platform-owned files, each entry with a reason | `ds:check` |
| `packages/app/.env.example` | E-mail delivery settings of the `foundation` dispatch (`OM_TEST_MODE`, `OM_DISABLE_EMAIL_DELIVERY`); `VEREINO_HOME_CLUB_SLUG`; `DEMO_MODE` default off; `RATE_LIMIT_STRATEGY`, `RATE_LIMIT_ENABLED` and the Railway proxy depth | #71, #485, #738 |
| `Dockerfile`, `.dockerignore`, `docker-compose*.yml`, `docker/scripts/dev-entrypoint.sh`, `scripts/railway-start.sh`, `scripts/railway-worker.sh`, `.railwayignore` | Paths moved to the `packages/app` workspace; image installs only `@vereino/app` and copies the shared packages; `DEMO_MODE` defaults to off in `docker-compose.fullapp*.yml` and the production image (`Dockerfile`); the Railway start scripts default `RATE_LIMIT_STRATEGY=redis` | Monorepo; #485; #738 |
| `.gitignore` (root) | The scaffold file, kept at the root by the monorepo move: app paths under `packages/app/`; agent skills in `.agents/skills/` and `skills-lock.json` committed (only the local links to `.ai/skills/<id>` overrides and `.agents/skills-quarantine/` ignored); the app workspace's integration-test output; local-only mockup files; the Storybook build of `packages/ui` | Monorepo; E1 (ENG-AC-03, #577) |

Files Vereino added inside platform-owned folders (for example `packages/app/src/components/BackendGreeting.tsx`, `ClubTimeZone.tsx`, `PlatformFlashTranslator.tsx`, `use-staff-person.ts`, `packages/app/src/lib/platform-flash.ts` and `packages/app/src/__tests__/`) are Vereino code, not patches; an upgrade keeps them as they are. The same holds for root files the scaffold generated and Vereino rewrote as a whole — the root `package.json` (the monorepo root), `yarn.lock`, `AGENTS.md` and `.ai/agentic.config.json`: they are not taken from the scaffold in an upgrade, so they need no row (audit of the E1 diff: `.ai/runs/2026-11-22-issue-577-audit-e1-diff-patches.md`).

## Questions

Ask on the issue you are working on, or open a feature issue for an idea. For anything about conduct, see the [Code of Conduct](CODE_OF_CONDUCT.md); for security, [`SECURITY.md`](SECURITY.md).
