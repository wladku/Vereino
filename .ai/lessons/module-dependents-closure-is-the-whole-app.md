---
title: "The Vereino modules' transitive dependents are the whole app: scoping CI by module dependents saves little"
modules: ["platform"]
areas: ["architecture", "testing"]
topics: ["ci", "integration-scope", "module-graph", "merge-train"]
---

# The Vereino modules' transitive dependents are the whole app: scoping CI by module dependents saves little

**Context**: #1405 added scoped integration runs on PRs (`scripts/ci-scope.mjs`). It builds the module graph from code: imports, DI names, keys a module owns (event ids, entity ids, contributor tokens), `/api/<m>/` and `/backend/<m>` routes, and the contributor seams (`people.departure.<m>`, `people.dataExport.<m>`, `club_core.clubExport.<m>`), where the owner of the seam calls the contributor. On 2026-12-10 the closure of the dependents of every tested module except `web_push` was all 16 tested modules. `people`, `club_core`, `activities` and `foundation` use or are used by almost every module, and the seams link every contributor back to `people` and `club_core`. Over the 61 code PRs merged 2026-12-07..10, following dependents transitively scoped 5 PRs (avg 8.4 of 9 shards), one step scoped 12 (8.1), and the changed modules alone scoped 20 (6.8). A third of the PRs touch a path that runs everything anyway: `yarn.lock`, `.github/`, `scripts/`, `packages/ui|core`, the app shell. The owner chose the changed modules alone (`DEPENDENTS_DEPTH = 0`, PR #1407): breaks between modules are caught by the full suite on the batch, and the bigger lever was running the four heavy non-required jobs on `push` only (4 → 0.94 heavy jobs per code PR over the same window).

**Problem**: A rule like "run the tests of the changed module and its dependents" looks like it cuts the suite to a few modules, but here it yields the full suite for most PRs. Counting the cost of a scope rule from the rule alone overstates the saving.

**Rule**: Before you propose or tune a CI scope rule, run `planScope` from `scripts/ci-scope.mjs` over the changed files of recently merged PRs (`gh pr list --state merged --json files`) for every candidate rule and compare scoped PRs and shards per PR. Check the graph with `readRepo('.').uses` rather than guessing it from module names, and remember that a module's catalogue counts as shared when another module's code uses its keys.

**Applies to**: `scripts/ci-scope.mjs` (`DEPENDENTS_DEPTH`, `SHARED_MODULE_PARTS`, `SMOKE_SPECS`), `.github/workflows/ci.yml` (`changes`, `integration-shard`), cross-module seams in `packages/app/src/modules/*/di.ts`.
