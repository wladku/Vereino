---
title: "A fix that touches only an integration spec still runs ESLint on it before the push"
modules: ["platform"]
areas: ["testing"]
topics: ["eslint", "yarn-verify", "integration-tests"]
---

# A fix that touches only an integration spec still runs ESLint on it before the push

**Context**: PR #1679 (2026-12-17): a merge-train retry run fixed the clean-up of
`packages/app/.ai/qa/tests/club_core/ISSUE-485-home-route-and-titles.spec.ts` and checked it with the QA `tsc`,
`qa-texts:check`, `lessons:check`, `guard` and the integration test, but not ESLint. The CI `gate` then failed at `lint`
on `throw new Error(\`status ${released.status}: …\`)`: `Invalid type "number" of template literal expression`
(`@typescript-eslint/restrict-template-expressions`). The PR went back to `merge-train-failed` for one character class.

**Problem**: The `.ai/qa/tests` specs are part of the app's typed ESLint run (`eslint .` in `@vereino/app`), but
`tsc` and Playwright accept a number in a template literal, so a test-only fix that skips `yarn verify` passes every
local check it ran and still breaks the gate.

**Rule**: Before pushing a change to an integration spec, run at least
`yarn workspace @vereino/app eslint <changed spec files>` (seconds), or the full `yarn verify`. In a template literal
wrap a number (an HTTP status, a count) in `String(...)`, as the rest of the suite does.

**Applies to**: every change under `packages/app/.ai/qa/tests/**`, especially merge-train retry and CI-fix runs.
