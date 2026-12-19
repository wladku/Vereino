---
title: "A QA probe can load the API catch-all in plain Node with three shims"
modules: ["foundation", "platform"]
areas: ["testing"]
topics: ["integration-probe", "api-catch-all", "node-loader-hooks", "cli-registry"]
---

# A QA probe can load the API catch-all in plain Node with three shims

**Context**: #1744 needed an integration test of fixture entries (a tenant prefix deny, a feature deny) that the running
app never registers. The probe (`.ai/qa/tests/_fixtures/tenant-deny-probe/probe.mjs`) compiles
`src/app/api/[...slug]/route.ts` with `compileAppSourceFile` and calls its `GET`, and runs `foundation` and `club_core`
CLI commands in its own process. Five runs failed, each on a different step, before the test passed.

**Problem**: The compiled catch-all leaves things that only a Next.js build resolves: bare `next/server`, `next/link`, …
(the `next` package has no `exports` map), the workspace packages `@vereino/*` (TypeScript sources with extensionless
imports, and `.css`), and a second `bootstrap()` that registers the command loaders again (`Duplicate command loader
registration`). An async `module.register` hook installed before the probe's own bootstrap breaks that bootstrap's
`.tsx` loading. A CLI command run in-process finds `getCliModules()` empty: only the `mercato` bin fills it.

**Rule**: In a probe that loads the catch-all: bootstrap first and call `registerCliModules(bootstrapData.modules)`
(from `@open-mercato/shared/modules/registry`) as the bin does; then, just before importing the catch-all, install a
sync in-thread `registerHooks` (`node:module`) that maps `next/<name>` to `next/<name>.js`, transpiles workspace
`.ts`/`.tsx` with `esbuild.transformSync` (resolving extensionless relative imports) and answers `.css` with an empty
module; wrap `commandRegistry.registerLoaders` to skip loader keys already registered. Register fixture DI values (such
as `apiRequestGuard`) after the catch-all is imported, since its bootstrap replaces the registrar list. Copy
`tenant-deny-probe/probe.mjs` instead of rediscovering this.

**Applies to**: `packages/app/.ai/qa/tests/_fixtures/*-probe/`, integration tests of catch-all patches and optional DI
seams.
