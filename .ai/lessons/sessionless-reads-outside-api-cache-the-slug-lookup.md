---
title: "A sessionless read outside /api caches its slug lookup instead of waiting for a rate limit"
modules: ["club_core"]
areas: ["module-data", "debugging"]
topics: ["rate-limit", "cache", "public-slug", "web-app", "cache-eviction"]
---

# A sessionless read outside /api caches its slug lookup instead of waiting for a rate limit

**Context**: #1060 (security report #1032). `/manifest.webmanifest`, `/app-icon/[size]` and the `<meta name="theme-color">` of every page on a club address ran the public slug lookup (D-024/D-026) on each request with no limit.

**Problem**: The per-client `metadata.rateLimit` is counted only by the API dispatcher (`src/app/api/[...slug]/route.ts`). A Next.js metadata route (`manifest.ts`), an app route outside `/api` and a layout's `generateViewport` never pass it, and a page render or a manifest cannot answer 429 anyway.

**Rule**: A sessionless read outside `/api` that resolves a club by its public slug reads it through a short per-slug cache (`club_core/lib/slug-cache.ts`; for the web app identity `services/web-app-club.ts`, 15 s, 500 slugs). Keep only public values under the slug, keep no failed read, and store the cache on `globalThis` so the page and route-handler layers share it. A cache alone does not stop a flood of distinct slugs (#1235, finding M-5 of #1208): each new slug is a miss, and when misses share one oldest-first bucket with real clubs they push the clubs out. So keep slugs that name no club (and loads still running) in a small bucket of their own that never evicts a known club (`maxUnknownEntries`, `isKnown`), and count every cache miss, never a hit, against a per-client limit through the `foundation` sessionless limiter (`WEB_APP_CLUB_LOOKUP_LIMIT`, client address as `getClientIp` reads it); over the limit, answer with the no-club fallback instead of looking up. An integration test that changes the club and reads one of these addresses right after it polls (`expect.poll`) for longer than the window.

**Applies to**: `packages/app/src/app/**` routes and layouts outside `/api`, `club_core/services/web-app.ts`, `club_core/services/request-club.ts`, `E31-S01`.
