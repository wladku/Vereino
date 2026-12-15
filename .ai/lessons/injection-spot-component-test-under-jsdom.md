---
title: "Prove an injection spot with a jsdom component test that registers a real widget"
modules: ["groups", "platform"]
areas: ["testing"]
topics: ["injection-spot", "jsdom", "jest", "rss-guard"]
---

# Prove an injection spot with a jsdom component test that registers a real widget

**Context**: #1599 added the staff-row spots of the group pages and had to prove, without an integration test, that a registered widget receives the context once per staff row. It was the first `@jest-environment jsdom` test file of the app: it failed before any test ran with `TypeError: timer.unref is not a function`, because `jest.setup.ts` gave the RSS guard (#977) the global `setInterval`, which under jsdom is jsdom's and returns a number. The first widget then never rendered, because the platform loader rejects a `Widget` whose `metadata.title` is empty.

**Problem**: `InjectionSpot` loads its widgets asynchronously from the client registry, so `renderToStaticMarkup` (the other component tests) always sees the loading state and renders nothing; a mocked spot proves nothing about the real loader.

**Rule**: Test a spot under `/** @jest-environment jsdom */` with `@testing-library/react`: register a test widget with `registerCoreInjectionWidgets([{ moduleId, key, source: 'app', loader: () => Promise.resolve({ metadata: { id, title }, Widget }) }])` and `registerCoreInjectionTables([{ moduleId, table: { [spotId]: [{ widgetId: id }] } }])` from `@open-mercato/shared/modules/widgets/injection-loader`, call `invalidateInjectionWidgetCache()`, render, then let the loader settle with a few `await act(() => new Promise((r) => setTimeout(r, 0)))`. Clear both registries in `afterEach`. `jest.setup.ts` takes the guard's timers from `node:timers`, so jsdom files work; keep it that way. Reference: `packages/app/src/modules/groups/__tests__/staff-row-spot.test.tsx`.

**Applies to**: component tests of injection spots and other client components in `packages/app/src/**`; `packages/app/jest.setup.ts`.
