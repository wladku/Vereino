---
title: "A test club from createClub has no club settings row until something saves one"
modules: ["club_core", "people", "foundation"]
areas: ["testing", "architecture"]
topics: ["club-settings", "integration-fixtures", "tenant-holds-club"]
---

# A test club from createClub has no club settings row until something saves one

**Context**: #1947 shows the club around an invited person's password page only for a tenant that holds a club. The
first version required a public slug, then a stored `club_core_club_settings` row. The integration test failed because
the platform page appeared instead, with no error. The `createClub` fixture (`createIsolatedTenant` + `bootstrapAdmin`)
writes no settings row, so `clubCoreSettings.get` answered the defaults with `updatedAt: null` and no `publicSlug`.

**Problem**: In production every club made by `club_core create-club` has a settings row with its public slug, and the
operator and library tenants have none (`tenantHoldsClub`), so "has a settings row" is the right test for "this tenant
is a club". A fixture club does not have one, though. Code that relies on that test then silently takes its
"not a club" branch in integration tests, and the cause is hard to see from the failure.

**Rule**: When code tells a club apart from a non-club tenant by its settings row (or its public slug), the integration
test first saves one: `updateClubSettings(request, club.adminToken, { shortName })` (or `publish(...)` from
`_fixtures/publication.ts` for a slug). Never weaken the check to make fixture clubs pass: without it the operator's own
invitation would show the operator organization as a club.

**Applies to**: `club_core/services/club-brand.ts`, `club_core/data/queries.ts` `tenantHoldsClub`, any page or service
that brands or branches on "is this tenant a club", and the `createClub` fixture in `.ai/qa/tests/_fixtures/club.ts`.
