---
title: "A contributor of another module receives the owner's rules through its context, never by a value import"
modules: ["groups", "activities", "payments", "people", "enrolment", "club_core"]
areas: ["architecture"]
topics: ["optional-di-contract", "module-boundaries", "eslint-boundaries"]
---

# A contributor of another module receives the owner's rules through its context, never by a value import

**Context**: #311 (season rollover) gave `activities` and `payments` season contributors for the contract `groups` declares in `groups/services/season-rollover.ts`. The contributors first imported `recordActionOf`, `copyEndsOn` and a throw helper from that file; `yarn lint` refused it with `boundaries/dependencies` ("Dependencies with kind \"value\" … moduleId=\"groups\" are not allowed in … moduleId=\"payments\"").

**Problem**: The module-boundaries rule allows a module to import only types from another Vereino module. A contract whose contributors need the owner's rules (or its error codes) cannot hand them over as exports.

**Rule**: Put the rules the contributors apply into the context object the owner passes to `preview`/`apply` (for the rollover: `SeasonRolloverContext.rules`, built from `groups/lib`), and import the contract with `import type` only. The owner's lib stays the single source and keeps its 100 % coverage.

**Applies to**: every optional-DI contributor contract (`groups.season.<module>`, `people.departure.<module>`, later ones) and any shared rule a contributor would otherwise import from the declaring module.

**Evidence (#1676)**: `enrolment/services/public-finder.ts` value-imported a sort helper from `club_core/lib/public-finder.ts` (the module that declares the block type) and `yarn verify` failed at `lint` with the same `boundaries/dependencies` error, only after typecheck and unit tests had passed. A pure helper that two modules need goes to `@vereino/core` (here `sortYoungestFirst`); a module-specific wrapper stays in the producing module's own `lib/` (`enrolment/lib/finder-order.ts`), which may still `import type` the other module's shapes. Run `npx eslint <changed module dirs>` before the full gate when a change crosses modules.
