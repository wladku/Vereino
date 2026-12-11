---
title: "A hand-resolved merge conflict runs yarn format before the push"
modules: ["platform"]
areas: ["spec-pr", "testing"]
topics: ["merge-conflict", "format-check", "verify"]
---

# A hand-resolved merge conflict runs yarn format before the push

**Context**: PR #1320 (#1310) merged `main` and resolved an import conflict in `facilities/components/RentalsTable.tsx` by keeping both sides' names in a multi-line import. The run checked typecheck, jest, `yarn guard` and four integration tests, pushed, and the required `gate` check failed at `format:check` 8 minutes into CI: the formatter wanted the import on one line. A third run had to fix it.

**Problem**: Conflict markers are resolved by hand, so the result follows no formatter; typecheck, unit and integration tests all accept it, and only `format:check` in `yarn verify` notices.

**Rule**: After resolving a conflict by hand, run `yarn format` (or `yarn format:check`) and commit its changes in the merge or a follow-up commit before pushing; better, run `yarn verify` (or at least `yarn verify --from format:check` after a typecheck pass).

**Applies to**: every `main` merge into a PR branch with conflicts (om-auto-fix-pr, om-auto-review-pr autofix, manual merges).
