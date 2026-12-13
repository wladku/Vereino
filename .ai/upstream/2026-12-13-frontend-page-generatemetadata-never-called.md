---
title: "bug(app): a frontend module page's generateMetadata is never called"
status: filed
channel: issue
upstream: "https://github.com/open-mercato/open-mercato/issues/12484"
found: 2026-12-13
open_mercato_version: 0.10.1
---

## Upstream evidence

Checked on upstream `main` at `f49ec5126` (2026-12-13).

- The frontend catch-all `generateMetadata` (`packages/create-app/template/src/app/(frontend)/[...slug]/page.tsx:44-56`, same in `apps/mercato`) builds the metadata only from the route manifest's static `title`/`titleKey` (from `page.meta.ts` or `metadata`).
- The generated `frontend-routes.generated.ts` loads a page as `mod.default ?? mod` (generator snapshot in `packages/cli/src/lib/generators/__tests__/module-subset.test.ts:383-410`). A named `generateMetadata` export of the page module is never reached.
- The scaffold's own example suggests it works: `packages/create-app/template/src/modules/example/frontend/blog/[id]/page.tsx:4-9` (and the `apps/mercato` copy) exports `generateMetadata()` returning "Overridden Blog Post", but `/blog/<id>` keeps the route's static title.
- Repro (code reading, not run on a fresh app): with the `example` module enabled, open `/blog/1`. The document title is not "Overridden Blog Post". Or put a `console.log` in the example's `generateMetadata`: it never runs.

Duplicate search (2026-12-13, `gh search issues --repo open-mercato/open-mercato --include-prs`): "generateMetadata frontend module page", "frontend route metadata title dynamic", "generateMetadata", "frontend metadata", "generateMetadata frontend". Only unrelated i18n/start-page PRs (#4343, #3734). No matching report.

## Vereino workaround

Lesson `frontend-page-server-data-and-metadata` (#487):
- `packages/app/src/app/(frontend)/[...slug]/page.tsx:30-35, 65-82` calls a static `Page.generateMetadata` attached to the default export, for routes without auth only, and merges it over the route title;
- pages using it: `club_core/frontend/p/[clubSlug]/**`, `facilities/frontend/p/[clubSlug]/places`, `training/frontend/library/o/[entryId]`.

Once upstream supports per-page metadata, move those pages to the upstream mechanism and drop the static-property lookup from the catch-all.

## Text to file

**Title:** bug(app): a frontend module page's generateMetadata is never called

## Summary

A module page under `frontend/` cannot set dynamic document metadata. The frontend catch-all's `generateMetadata` only uses the route's static `title`/`titleKey`. The generated route manifest hands over only the page's default export, so a `generateMetadata` exported from the page module is silently ignored. The scaffold's example page `example/frontend/blog/[id]/page.tsx` exports one, which suggests to module authors that it works.

## Page URL

`/blog/1` (scaffold example)

## Steps to reproduce

1. A fresh app with the `example` module enabled, `yarn dev`.
2. Open `/blog/1`.

## Expected result

The tab title is "Overridden Blog Post" (from the page's `generateMetadata`). In general, a public module page (a product, an article, an event) can set its title, description and Open Graph tags from its data.

## Actual result

The route's static title is used. The page's `generateMetadata` never runs.

## Environment

- Version or branch: `main` (`f49ec5126`), also 0.10.1
- Module or area: create-app template / `apps/mercato` frontend catch-all, CLI route generator

## Suggested fix

- Have the generator expose the page module's `generateMetadata` in the manifest, e.g. a `loadMetadata: () => import(page).then(m => m.generateMetadata)`.
- In the catch-all's `generateMetadata`, call it with `{ params, searchParams }` for a matched route and merge the result over the static title. Respect `requireAuth`/`requireCustomerAuth`: either skip it for protected routes or run the same auth check first.
- Alternatively, remove `generateMetadata` from the example page and document that frontend module pages take only static metadata.
