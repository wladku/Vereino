# Run: `yarn dev` still skips the generated bootstrap registry (#1412)

- **Trigger**: cezar run `01f5ccac-32f4-464d-bcfd-ef217dddcbe1` (workflow `vereino-issue`, `om-auto-fix-issue`), issue #1412 labelled `cezar` (follow-up of #1374 / PR #1383).
- **Branch**: `fix/issue-1412-yarn-dev-bootstrap-registry`.
- **Spec**: none (bug fix, `direct`).

## Steps

1. Duplicate guard (`/api/v1/runs`): only this run for 1412. Claimed the issue (assignee, `in-progress`, `🤖` claim comment naming run, worktree and branch).
2. Located the gap: the `yarn dev` runtime starts the CLI as `node <@open-mercato/cli/bin/mercato>` through `resolveMercatoInvocation` (`dev-spawn-utils.mjs`, platform scaffold) at two call sites: `dev-runtime.mjs` `spawnMercato` (the app server, i.e. `server dev`) and `dev.mjs` `spawnMcpCommand`. Neither imports `mercato-cli.mjs`, so the hooks of #1374 never load there.
3. Added `cliModuleHooksEnv(env, preloadUrl)` and `CLI_MODULE_HOOKS_PRELOAD_URL` to `vereino-cli-module-hooks.mjs` (reusing `withPreload`), and spread it into the env of both spawn sites. `dev-spawn-utils.mjs` stays untouched.
4. Unit test for the new helper (`vereino-cli-module-hooks.test.mjs`).
5. Updated lesson `cli-bootstrap-registry-loads-app-pages`.

## Decisions

- Env at the two `mercato` spawn sites rather than importing the register module at the top of `dev.mjs`: that would preload the hooks into every process `yarn dev` starts (yarn, Next, docker helpers), not only the CLI.
- `NODE_OPTIONS` (not an `--import` argument) so the preload also reaches the processes the CLI spawns, and the `mercato` shim fallback of `resolveMercatoInvocation` gets it too.

## Files changed

- `packages/app/scripts/vereino-cli-module-hooks.mjs`
- `packages/app/scripts/__tests__/vereino-cli-module-hooks.test.mjs`
- `packages/app/scripts/dev-runtime.mjs`
- `packages/app/scripts/dev.mjs`
- `.ai/lessons/cli-bootstrap-registry-loads-app-pages.md`

## Commands and results

- `yarn test:scripts`: 997 tests, 997 pass, 0 fail; coverage 100 / 100 / 100 (`vereino-cli-module-hooks.mjs` 100 %).
- Reproduction after `yarn generate`, from `packages/app`:
  - `node ../../node_modules/@open-mercato/cli/bin/mercato foundation --help` (the old dev runtime invocation) logs
    `ERROR [shared:bootstrap] Failed to load generated registry … TypeError [ERR_UNKNOWN_FILE_EXTENSION]: Unknown file extension ".tsx" for …/packages/ui/src/admin/audience-picker.tsx`.
  - The same command with `NODE_OPTIONS` from `cliModuleHooksEnv(process.env)` logs no registry error.
- `node --check` on `dev.mjs` and `dev-runtime.mjs`: OK.
- `yarn verify`: all 27 steps passed. `yarn guard`: no blocking findings.
- No integration test: the change touches no route, page or test spec; `yarn dev` itself is not covered by the integration runner.

## Open problems / next steps

- None. Reporting the CLI bundle issue upstream stays out of scope (issue).
