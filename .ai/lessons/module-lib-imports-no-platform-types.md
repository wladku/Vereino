---
title: "Module lib code takes no platform import, not even a type: declare the translator shape locally"
modules: ["foundation", "people"]
areas: ["architecture", "testing"]
topics: ["module-lib", "no-restricted-imports", "i18n"]
---

# Module lib code takes no platform import, not even a type: declare the translator shape locally

**Context**: #1899 moved the invitation e-mail copy into `foundation/lib/invitation-copy.ts` so the e-mail and its preview share one function. The first version kept `import type { TranslateWithFallbackFn } from '@open-mercato/shared/lib/i18n/translate'`, and its unit test used the platform's `createFallbackTranslator`. `yarn typecheck` and the unit test passed; `yarn verify` failed at `lint` with `no-restricted-imports` (S4.9: pure domain code must not depend on the platform, the ORM, React or Next.js), for the type import too and for the test file.

**Problem**: Copy functions in `services/` naturally use the platform translator type, so moving them to `lib/` (for the 100 % coverage rule or reuse) carries the import along. Neither typecheck nor jest notices; only lint does, after a long gate step.

**Rule**: In `packages/app/src/modules/<id>/lib/**` (and its `__tests__`), declare the narrow function shape you need — e.g. `type Translate = (key: string, fallback: string, params: P) => string` — and let the service pass the platform translator, which satisfies it structurally. In the test, write a tiny translator over the module's `i18n/*.json` instead of importing the platform one. Run `yarn lint` (or `yarn verify --from lint`) on such a move before the full gate.

**Applies to**: every module's `lib/` folder; translators, loggers, entity managers and any other platform type a pure function receives.
