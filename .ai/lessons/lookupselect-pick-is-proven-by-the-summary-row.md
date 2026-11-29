---
title: "After a LookupSelect pick, assert the summary row, never the option's aria-selected"
modules: ["platform", "people", "club_core", "groups"]
areas: ["testing", "backend-ui"]
topics: ["lookup-select", "integration-tests", "flaky-tests", "platform-upgrade"]
---

# After a LookupSelect pick, assert the summary row, never the option's aria-selected

**Context**: The merge train failed PR #928 (#927) on J-001 in both attempts, at two different picks (a section coordinator, then a new ward): `expect(option).toHaveAttribute('aria-selected', 'true')` timed out with "element(s) not found" right after the option was clicked. J-001 had already failed the same way once on #887, the Open Mercato 0.10.1 upgrade. The PR's own CI and the batch before it passed, so it looked unrelated to the change.

**Problem**: `@open-mercato/ui` 0.10.1 `LookupSelect` ends a pick by collapsing the list into one summary row (`[data-testid="lookup-select-selected"]`) as soon as the host adopts the id (`commitSelection` → `finishSelection`). The clicked option carries `aria-selected="true"` for one render only, so the assertion passes only when Playwright polls inside that window: a timing race that fails at random.

**Rule**: After clicking a `LookupSelect` option in a host that keeps the `value`, prove the pick with `expect(scope.getByTestId('lookup-select-selected')).toContainText(<name>)`. Assert an option's `aria-selected` only in a host that keeps the list open (value stays `null`, multi-add pickers).

**Applies to**: `packages/app/.ai/qa/tests/**` helpers that pick through `LookupSelect` (J-001 and J-002 `lookupPerson`), `@open-mercato/ui` upgrades that change `LookupSelect` collapse behaviour.
