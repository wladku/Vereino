---
title: "A repository .mjs script that jest loads needs its own transformer; ts-jest leaves .mjs as an ES module"
modules: ["platform"]
areas: ["testing"]
topics: ["jest", "esm", "memory", "rss-guard"]
---

# A repository .mjs script that jest loads needs its own transformer; ts-jest leaves .mjs as an ES module

**Context**: #977 shares one RSS guard (`scripts/test-rss-guard.mjs`) between the `node --test` suites (preloaded with `--import`) and jest (`packages/app/jest.setup.ts`). Importing the `.mjs` from the jest setup failed with "Must use import to load ES Module", with or without a ts-jest transform entry for it: TypeScript always emits an `.mjs` file as an ES module whatever `module` says, and jest 30.5 without `--experimental-vm-modules` cannot `require` one.

**Problem**: The obvious fixes (a ts-jest transform with `module: commonjs`, adding `mjs` to `moduleFileExtensions`) do not change the output, and switching jest to ESM mode would touch every test.

**Rule**: Map the one `.mjs` file in `transform` to `packages/app/scripts/jest-esm-transformer.cjs`, which compiles it with `ts.transpileModule` under a `.js` file name so `module: commonjs` applies. Keep shared test-process code framework-free and side effects injected, so it is unit-tested under `test:scripts` once and loaded by both runners. The guard checks memory on an interval, so it catches leaks that yield to the event loop; a purely synchronous allocation loop is left to the heap cap and the server watchdog.

**Applies to**: `packages/app/jest.config.cjs`, `packages/app/jest.setup.ts`, `scripts/test-rss-guard.mjs`, any future root `.mjs` helper a jest setup file loads.
