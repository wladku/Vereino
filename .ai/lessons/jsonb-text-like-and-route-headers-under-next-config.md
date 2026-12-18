---
title: "Never LIKE-match jsonb as text; a route header that next.config also sets is overridden"
modules: ["training", "platform"]
areas: ["module-data", "debugging"]
topics: ["jsonb", "raw-sql", "attachments", "csp", "headers", "next-config"]
---

# Never LIKE-match jsonb as text; a route header that next.config also sets is overridden

**Context**: Training outline files (#1732). (1) `outlineImageReferences` counted the outlines that still use an exercise image with `parts::text like '%"attachmentId":"<id>"%'`. `parts` is `jsonb`, and `jsonb::text` writes `{"attachmentId": "<id>"}` with a space after the colon, so the pattern never matched: the count was always 0 and an image shared by a series outline and its session copies was released as soon as one of them dropped it. No unit test could see it; only the integration check that the `attachments` row survives showed the rule. (2) The new file route set `Content-Security-Policy: sandbox` on its response, but the browser received the app's page CSP: `next.config.ts` `headers()` sets a CSP for `/:path*`, and config headers override a header the route handler sets.

**Problem**: Text matching on serialized JSON depends on the serializer's whitespace, which differs between `json` and `jsonb` and between drivers; it fails silently. A route header that the global config also sets looks right in code and in a unit test, and is wrong on the wire.

**Rule**: Match a value inside `jsonb` with JSON operators or a JSON path, never with `like` on `::text` — e.g. `exists (select 1 from jsonb_path_query(col, 'lax $[*].attachmentId') v where v #>> '{}' = ?)` (lax mode reads a malformed row as no match; keep `?` out of the path, it is the driver's placeholder). A response header that `next.config.ts` sets for all paths (CSP, `X-Content-Type-Options`, `Referrer-Policy`) is changed for one route by its own `source` entry in `buildSecurityHeaders`, as `/api/attachments/file/:path*` does, and the integration test asserts the header the browser receives.

**Applies to**: `training/data/queries.ts` `outlineFileReferences`, every raw SQL over `jsonb` columns in `data/queries.ts` files, `packages/app/next.config.ts`, any route that serves user files inline.
