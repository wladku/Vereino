---
title: "feat(shared): pass the request context to makeCrudRoute list.transformItem"
status: filed
channel: pull-request
upstream: "https://github.com/open-mercato/open-mercato/pull/12498"
found: 2026-12-13
open_mercato_version: 0.10.1
---

<!-- Low value: nice-to-have API ergonomics, file after the higher-value records. -->

## Upstream evidence

Checked on upstream `main` at `f49ec5126` (2026-12-13), `packages/shared/src/lib/crud/factory.ts`.

- `:323`: `transformItem?: (item: any) => any`.
- It is called as `opts.list.transformItem(i)` with the item only (`:2833`, `:2906`).
- The neighbours get the context: `buildFilters(query, ctx)` (`:322`), `afterList(res, ctx & { query })` (`:222`).
- So a per-request mapping (shaping a column by the caller's features or locale, say) cannot live in `transformItem`. It has to be done afterwards in `afterList` over the whole response, which runs after custom-field decoration and is easy to miss on the export paths.

Duplicate search (2026-12-13, `gh search issues --repo open-mercato/open-mercato --include-prs`): "transformItem", "makeCrudRoute transformItem context". Results were unrelated (#1821 payload casing, #10951 enrichers, #9345 Enterprise field-level access). No request for a context argument.

## Vereino workaround

Lesson `hidden-columns-and-club-wide-reads-in-scoped-lists`: Vereino does not project a per-caller column and strip it later. It shapes such data in its own list handlers or `afterList`. Nothing to remove once this lands; new list routes can use the context argument.

## Text to file

**Title:** feat(shared): pass the request context to `makeCrudRoute` `list.transformItem`

## Summary

`list.transformItem` in `makeCrudRoute` receives only the row, while `buildFilters` and `afterList` receive the `CrudCtx`. A route that needs request-dependent shaping per row (the caller's features, locale, organization) cannot do it there. It has to post-process the whole response in `afterList`. This adds the context as an optional second argument. Existing one-argument callbacks are unaffected.

## Changes

- `packages/shared/src/lib/crud/factory.ts`:
  - `transformItem?: (item: any, ctx: CrudCtx & { query: TList }) => any`;
  - both call sites (`:2833`, `:2906`) pass `{ ...ctx, query }`, the same shape as `afterList`.
- Docs: mention the new argument where `transformItem` is described (`packages/shared` AGENTS/CRUD docs).

## Specification

- [x] N/A (minor change, no spec needed)

## Testing

- Unit test in `packages/shared/src/lib/crud/__tests__/`: a route whose `transformItem` reads `ctx.auth` and `ctx.query` gets both on the list path and on the next-page (CSV/export) path, and a one-argument `transformItem` still works.
- `yarn test --filter @open-mercato/shared`, `yarn typecheck`.

## Linked issues

None found.
