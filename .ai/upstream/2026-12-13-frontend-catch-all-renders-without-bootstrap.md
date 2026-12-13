---
title: "fix(app): bootstrap the frontend catch-all before rendering a page without auth"
status: filed
channel: pull-request
upstream: "https://github.com/open-mercato/open-mercato/pull/12496"
found: 2026-12-13
open_mercato_version: 0.10.1
---

## Upstream evidence

Checked on upstream `main` at `f49ec5126` (2026-12-13). The same code is in both copies:
- `packages/create-app/template/src/app/(frontend)/[...slug]/page.tsx`
- `apps/mercato/src/app/(frontend)/[...slug]/page.tsx`

- `ensureServerBootstrap()` (`:24-27`) runs only in these places:
  - on the customer-portal path (`:77`);
  - inside `ensureContainer` (`:107-113`), which runs only for a `requireFeatures` check or a page middleware that asks for the container.
- A route without `requireAuth`/`requireCustomerAuth` reaches `match.route.load()` and renders (`:146`) with nothing bootstrapped.
- A server component on such a route that calls `createRequestContainer()` fails on the first request after the process starts with `[Bootstrap] DI registrars not registered`. It works once any API request has bootstrapped the process.
- `instrumentation.ts` bootstraps at start only with `OM_PROCESS_CONTAINER_ROOT`/`OM_REQUEST_CONTAINER_MEMO` (off by default).
- The template already guards the same failure on `/start`: `src/app/__tests__/start-page-bootstrap.test.ts` (#5817).
- In-tree page likely affected: `content/frontend/terms/page.tsx` (and `privacy`) builds a container on a public route. It catches the error and falls back after reporting `content.legal_documents.request_setup_failed`.

Repro: `yarn build && yarn start`, then make the first request a public module page that resolves a service through `createRequestContainer()`. It answers with the error page (or the fallback above); the same request after any `/api/*` call works.

Duplicate search (2026-12-13, `gh search issues --repo open-mercato/open-mercato --include-prs`): "ensureServerBootstrap frontend", "DI registrars not registered", "frontend catch-all bootstrap", "frontend page bootstrap first request", "createRequestContainer frontend page cold start", "catch-all page bootstrap", "registerDiRegistrars", "frontend catch-all", "ensureServerBootstrap", "bootstrap frontend". Found #7588/#7648, the same error in `mercato db migrate` (CLI, different path), and #4937 (worker/CLI DI hook). Nothing on the frontend catch-all.

## Vereino workaround

#1314, fixed in PR #1323 (`0fa8c9ca0`): `packages/app/src/app/(frontend)/[...slug]/page.tsx` calls `ensureServerBootstrap()` at the start of every render and of `generateMetadata`. The file is in the CONTRIBUTING.md patch table (other rows touch the same file). Once upstream bootstraps before `load()`, drop the Vereino-only calls at the next scaffold refresh.

## Text to file

**Title:** fix(app): bootstrap the frontend catch-all before rendering a page without auth

## Summary

The frontend catch-all `(frontend)/[...slug]/page.tsx`, in both the create-app template and `apps/mercato`, calls `ensureServerBootstrap()` only on the portal path and inside `ensureContainer`. A public module page (no `requireAuth`) is loaded and rendered without bootstrap. If its server component calls `createRequestContainer()`, the first request after a start fails with `DI registrars not registered`, and later requests work once an API route has bootstrapped the process. This is the same failure #5817 fixed for `/start`.

## Changes

- `packages/create-app/template/src/app/(frontend)/[...slug]/page.tsx` and `apps/mercato/src/app/(frontend)/[...slug]/page.tsx`: `await ensureServerBootstrap()` once at the top of `renderSiteCatchAll`, before any branch; `bootstrap()` is idempotent, so the existing calls stay harmless.
- Test next to `start-page-bootstrap.test.ts`: renders the catch-all for a route with no auth, with `@/bootstrap` mocked, and asserts that `bootstrap` ran before `route.load()`.

## Testing

- `yarn test` for the template's `src/app/(frontend)/__tests__`.
- Manual: `yarn build && yarn start`, first request to a public module page that resolves a service from the container. It renders, with no `DI registrars not registered`.

## Linked issues

Related: #5817 (`/start` cold-process bootstrap).
