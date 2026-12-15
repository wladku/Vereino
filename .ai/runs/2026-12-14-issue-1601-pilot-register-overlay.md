# Run: issue #1601 — `pilot_register` from the Enterprise package in an overlay build

- **Trigger:** cezar run `137ebe7c-c9fc-4cfd-9252-3a2e7f0c9b16` (workflow `vereino-issue`, `issue.labeled` `cezar`), skill
  `om-auto-fix-issue`.
- **Issue:** #1601 (owner decision 2026-12-14: unblocked once PR #1534 merged; #1534 is on `main` as 9f51853cd).
- **Branch:** `feat/issue-1601-enterprise-switch-pilot-register`.
- **Spec:** `.ai/specs/2026-11-23-vereino-enterprise-package.md` (changelog file
  `2026-12-14-issue-1601-pilot-register-overlay.md`); decision D-063 point 4.

## Goal

An overlay build (`NEXT_PUBLIC_VEREINO_ENTERPRISE=true`) registers `pilot_register` from `@vereino/enterprise` instead of
the public module, without registering the id twice; with Enterprise off nothing changes.

## Steps and decisions

1. Duplicate guard: no other queued or running run for #1601. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. `packages/app/src/modules.ts`: first moved the public entry into an `else` branch of the `enterprise-switch` block.
   `yarn generate` then put `pilot_register` last in `enabled-module-ids.generated.ts` (it was between `duties` and
   `open_events`). The acceptance criterion is "with Enterprise off the registry is unchanged", so the entry went back
   to its own place under `if (!parseBooleanWithDefault(process.env.NEXT_PUBLIC_VEREINO_ENTERPRISE, false))`, the
   negation the issue also allows. The line names no package, so it stays outside the switch markers
   (`forbidden-packages:check`). The Enterprise entry is added inside the block with no `overrides`.
3. The overlay fixture (`packages/app/.ai/qa/fixtures/enterprise-overlay/`) gains the stub module `pilot_register`
   (`index.ts` with `metadata`, empty `en`/`pl` catalogs), like the `equipment` and `grant_settlement` stubs (#1567);
   `ENTERPRISE_MODULE_IDS`, the package description and the README list it.
4. Checked that no other module imports `pilot_register` or reads its tables: every caller uses an optional DI service
   (`apiRequestGuard`, `pilotRegisterPublicIntake`, `account_links.clubLapse`) or registers its own
   `pilotRegisterUsage.<module>` contributor, so an overlay build without the real module only loses the operator pages
   (as the issue accepts until the private module lands).

## Commands and results

See the PR body for the final evidence; recorded here as they ran.

- `yarn generate` with Enterprise off, on `main`'s `modules.ts` and on this branch's: `diff -r` of
  `packages/app/.mercato/generated` shows only the openapi input fingerprint (`structure` in
  `openapi.generated.checksum`, a cache key over the `modules.ts` source); every generated file is identical.
- Overlay shape, as the CI job `enterprise-overlay` runs it (fixture copied to `packages/enterprise`,
  `node scripts/enterprise-overlay.mjs --ci`, `NEXT_PUBLIC_VEREINO_ENTERPRISE=true`): `yarn generate` 0, no duplicate
  warning, `enabled-module-ids.generated.ts` holds `pilot_register` once; `yarn typecheck` 0;
  `yarn forbidden-packages:check --overlay` 0; `contracts:check`, `route-isolation:check` and
  `i18n:check-hardcoded --strict` with `--modules-root ../enterprise/src/modules` 0;
  `yarn test:integration:vereino --filter ENT-TEST-03`: `1 passed (1.9m)`. The CLI migration step (needs the job's
  Postgres service) was not run locally; it checks only `enterprise_demo`, which this change does not touch.
- Worktree restored to the public shape afterwards (`package.json`, `yarn.lock`, `packages/enterprise`,
  `packages/node_modules`, the CI trust file), `yarn install --immutable`, `yarn generate`.

## Finding: the public module directory shadows the package's module

In the overlay shape the generated files import every file of the public module (`@/modules/pilot_register/index`,
`di`, `acl`, `data/entities`, routes, pages, subscribers, worker) and only the catalogs also from the package: the
platform generator resolves each module file in `src/modules/<id>/` of the app first and in the package second,
whatever `from` says. So, while the public directory stays, an overlay build keeps running the public
`pilot_register` (the staging note in the issue, "the overlay image has no `pilot_register`", does not hold: it keeps
the public one), and once the private module lands, every file of it with the same path as a public file is shadowed.
The private module takes effect only when the public directory is gone from that build. Not changed here (the issue
keeps the directory; removing it is the owner's later step); reported on the issue and the PR, and recorded as lesson
`app-module-files-shadow-a-package-module-with-the-same-id`.

## Files changed

- `packages/app/src/modules.ts`
- `packages/app/.ai/qa/fixtures/enterprise-overlay/{README.md,package.json,src/index.ts}`
- `packages/app/.ai/qa/fixtures/enterprise-overlay/src/modules/pilot_register/{index.ts,i18n/en.json,i18n/pl.json}`
- `.ai/specs/changelog/2026-11-23-vereino-enterprise-package/2026-12-14-issue-1601-pilot-register-overlay.md`
- `.ai/lessons/app-module-files-shadow-a-package-module-with-the-same-id.md`
- this run log

## Open problems / next steps

- The private `pilot_register` module in `vereino-enterprise` lands separately; until then the staging overlay image
  has no `pilot_register` (operator pages only).
- Removing the public module directory is a later step after staging. Because of the shadowing above, the private
  module can be tried on staging only after that removal, or after the overlay step drops the app directory of every
  id the package ships; that is the owner's decision.
