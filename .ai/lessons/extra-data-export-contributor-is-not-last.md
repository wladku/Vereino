---
title: "A test of an extra data export contributor asserts its place among the extras, never that it is last"
modules: ["people", "training"]
areas: ["testing"]
topics: ["data-export", "contributor-order", "integration-tests"]
---

# A test of an extra data export contributor asserts its place among the extras, never that it is last

**Context**: PR #1658 (#1638) registered `people.dataExport.training`, the first real module outside
`DATA_EXPORT_CONTRIBUTOR_MODULES`. Its own CI was green, but the merge train failed `ISSUE-1409`, whose probe adds a
`qa_fixture` contributor and asserted `document.sections.at(-1)?.table === 'qa_fixture_rows'`: the extra modules are
sorted by module id (`extraContributorModules`), so `training` sections now follow `qa_fixture`.

**Problem**: "Last in the file" was only true while the running app had no extra contributor of its own. Each new
optional contributor whose id sorts after the fixture breaks it again, and only that integration test notices.

**Rule**: Assert the position an extra contributor's section is promised: after every listed module and in module id
order among the extras (only sections of modules whose id sorts after the fixture's may follow it). A new extra
contributor runs `ISSUE-1409` locally before its PR.

**Applies to**: `packages/app/.ai/qa/tests/people/ISSUE-1409-extra-data-export-contributor.spec.ts`, any module that
registers `people.dataExport.<module>` outside the listed modules.
