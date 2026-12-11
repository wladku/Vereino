---
title: "Every server page and layout that reaches the DI container calls bootstrap() itself"
modules: ["platform", "club_core", "people"]
areas: ["architecture", "debugging"]
topics: ["bootstrap", "di-container", "cold-start"]
---

# Every server page and layout that reaches the DI container calls bootstrap() itself

**Context**: #1314. The frontend catch-all (`src/app/(frontend)/[...slug]/page.tsx`) called `bootstrap()` only on the staff and portal auth paths and in its `generateMetadata`. A sessionless module page (`/club/i/<token>`, `/p/<slug>`, `/p/<slug>/events/<event>`) builds its own request container, so the first such request after a start failed with `[Bootstrap] DI registrars not registered` (the invitation page answered 500) while every later request worked. Health checks that call `/api/healthz` first hid it on the hosts; the club-domain test process, whose readiness probe is `GET /login`, showed it. The `/backend` index page and both layouts had the same gap, silently (their reads fall back on any error).

**Problem**: Registration is process-global, so a missing `bootstrap()` only shows on the first request a fresh process gets, and only when no other entry point (an API route, another page) ran first. Layouts and pages render side by side, so one bootstrapping does not cover the other.

**Rule**: A server page, layout or `generateMetadata` under `src/app` that calls `createRequestContainer()` (directly or through a module page or service) calls `bootstrap()` from `@/bootstrap` first, unconditionally; it is idempotent. Route handlers use `@/bootstrap-api` instead (lesson `app-route-handlers-use-the-api-bootstrap`). To test a cold start, start a fresh `startClubDomainApp()` per case, make the page the first request and assert on `app.log()`.

**Applies to**: `packages/app/src/app/**/page.tsx`, `packages/app/src/app/**/layout.tsx`, `.ai/qa/tests/_fixtures/club-domain.ts`, `.ai/qa/tests/platform/ISSUE-1314-first-request-bootstrap.spec.ts`.
