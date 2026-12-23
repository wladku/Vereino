---
title: "The proxy can override a next.config header but never remove it; module answers reach it only through a global slot"
modules: ["platform", "club_core"]
areas: ["architecture", "debugging"]
topics: ["proxy", "security-headers", "next-config", "framing"]
---

# The proxy can override a next.config header but never remove it; module answers reach it only through a global slot

**Context**: The per-route framing seam (#1895) had to omit `X-Frame-Options` on a route a module declares at run time, while `next.config.ts` sent `SAMEORIGIN` on `/:path*`.

**Problem**: Next.js 16 resolves the config's `headers()` before the proxy (`src/proxy.ts`) and merges the proxy's response headers on top only when they are non-empty (`next/dist/server/lib/router-utils/resolve-routes.js`), so `response.headers.delete(...)` in the proxy changes nothing and an empty value is skipped. The config is evaluated at build time, so it cannot know run-time declarations. Separately, the proxy is its own bundle that runs before bootstrap: importing `@/bootstrap` or a module's services there pulls in the registry and MikroORM, and `src/instrumentation.ts` is bundled in yet another layer, so building request containers there loads a second copy of the modules and entities.

**Rule**: To let the proxy decide a header per request, take that header out of the config for a fixed path namespace (a negative-lookahead `source`, e.g. `/:path((?!embed(?:/|$)).*)`, checked with Next's `getPathMatch`) and have the proxy send the safe default itself on every page. For a module's answer, install a resolver in a `globalThis` slot from code that runs with the app's request containers (a module's `di.ts` `register`; `GET /api/healthz` builds one before a deployment takes traffic) and read it from the proxy with a timeout, failing closed when it is missing. Prove it end to end with an integration test on a production build (`startClubDomainApp` with a `node --import` QA preload when no module declares anything yet).

**Applies to**: `packages/app/next.config.ts`, `packages/app/src/proxy.ts`, `@vereino/core` `frame-policy.ts`, `club_core/services/frameable-routes.ts`, any future per-request response header.
