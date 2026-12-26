---
title: "A path-based guard compares paths ignoring letter case, as the platform route matcher does"
modules: ["foundation", "platform"]
areas: ["architecture", "debugging"]
topics: ["security", "access-control", "routing", "tenant-deny"]
---

# A path-based guard compares paths ignoring letter case, as the platform route matcher does

**Context**: The tenant prefix deny (`foundation/lib/tenant-deny.ts`, #1744) compared the request path with the
registered prefixes case-sensitively. The platform's `matchRoutePattern` (`@open-mercato/shared`,
`dist/modules/registry.js`) compares static path segments with `toLowerCase()`, so `/api/People/Persons` reaches the
route of `/api/people/persons` while the deny did not match it (security report since 2026-12-06, #1957).

**Problem**: A guard that decides by path is only as strict as the matcher that dispatches the request. Any difference
in normalisation (letter case, trailing slashes) between the guard and the router is a bypass, and unit tests written
with lower-case paths never show it. Next.js file routing itself is case-sensitive (`/API/...` never reaches
`app/api/[...slug]`), but everything after the catch-all's root goes through the platform matcher.

**Rule**: A Vereino check that allows or refuses by request path normalises the path the way the platform matcher does
before comparing: lower-case both the path and the stored patterns (store them lower-cased at registration) and strip
the trailing slash. Its tests include a mixed-case path that must match and a different-case path that shares only a
textual prefix that must not.

**Applies to**: `foundation/lib/tenant-deny.ts` (`matchingPrefixDenies`, `normalizePrefix`), and any new path-based
guard, middleware or allow-list on the API catch-all or the backend page catch-all.
