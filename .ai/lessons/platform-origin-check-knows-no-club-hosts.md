---
title: "Never pass a club-host request to getSecurityEmailBaseUrl; build Vereino's links on the club origin"
modules: ["foundation", "people", "club_core"]
areas: ["architecture", "debugging"]
topics: ["origin-check", "club-domain", "email-links"]
---

# Never pass a club-host request to getSecurityEmailBaseUrl; build Vereino's links on the club origin

**Context**: #1329 (2026-12-08). "Send the invitation again" answered 500 on `victoria.staging.vereino.org` and 200 on
`app.staging.vereino.org`. `resendInvitation` called `getSecurityEmailBaseUrl(ctx.request)`, whose origin check
(`assertAllowedAppOrigin`) knows only the exact origins of `APP_URL`, `NEXT_PUBLIC_APP_URL` and `APP_ALLOWED_ORIGINS`;
it threw `AppOriginRejectedError`, which `errorResponse` maps to 500.

**Problem**: Every club address `<slug>.<VEREINO_CLUB_DOMAIN>` is a legitimate host, but none is on the platform list,
and the platform has no wildcard. Unit tests and the shared integration app (one club, `APP_URL` only) never see it;
only a request on a club host does.

**Rule**: A link Vereino builds itself takes its base from the club (`clubOrigin(publicSlug)`, else
`getSecurityEmailBaseUrl(undefined)`), never from the request. When the request's origin still needs checking, call
`assertAllowedAppOrigin(request, originCheckEnv(process.env, clubBase))` (`foundation/lib/email-link-origin.ts`): the
platform list plus that one exact club origin, and map `AppOriginRejectedError` to a coded 403. Cover a new club-host
flow with a test on `startClubDomainApp` (`_fixtures/club-domain.ts`).

**Applies to**: `foundation/services/accounts.ts`, any module that sends a security or invitation link, platform
flows started on a club host (`auth.users.create`'s invitation, password reset) which still need an upstream fix.
