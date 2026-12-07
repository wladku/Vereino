---
title: "Order a makeCrudRoute list by another module's value in afterList, over every matching key"
modules: ["training"]
areas: ["module-data"]
topics: ["make-crud-route", "sorting", "pagination", "module-boundaries"]
---

# Order a makeCrudRoute list by another module's value in afterList, over every matching key

**Context**: #1270. The coach's outline list was sorted by `updated_at`; a series outline's copies share one `updated_at`, so PostgreSQL returned them in arbitrary order. The value the coach needs (the session's date) lives in `activities` and is read through its DI facts service (DD-O07a), so neither `sortFieldMap` nor a query-engine join to its table may order by it.

**Problem**: Sorting only the returned page in `afterList` looks right with one page and is wrong as soon as there are two: page 2 may hold earlier rows than page 1. A sort over a non-unique column without a tie-breaker is not stable between loads either.

**Rule**: Give every `makeCrudRoute` list a `tiebreakSortField: 'id'`. To order by a value another module owns, accept the sort value in the list schema, map it in `sortFieldMap` to a real column (so the factory's query stays valid), and in `afterList` read the keys of every row the list's own `buildFilters` matches (same query engine, same tenant, organization and `ids` handling as the factory), order them with a pure, unit-tested comparator ending in the id, slice the requested page and load that page's rows; `total` stays the factory's. Cap the key read and fall back to the column order above the cap. See `orderBySessionDate` in `training/api/shared.ts`.

**Applies to**: `makeCrudRoute` list routes in `packages/app/src/modules/*/api/**` whose order depends on data of another module.
