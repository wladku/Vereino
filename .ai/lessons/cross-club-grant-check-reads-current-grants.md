---
title: "A grant check of a club other than the request's own reads the current grants"
modules: ["account_links", "platform"]
areas: ["architecture", "module-data"]
topics: ["rbac", "all-clubs", "cross-club"]
---

# A grant check of a club other than the request's own reads the current grants

**Context**: "All clubs" (#1141, #1969) checks, for each linked club, whether that club's own user holds the features a
contributor needs, while the request itself runs on another club's address.

**Problem**: The platform's `rbacService.userHasAllFeatures` answers from its ACL cache, and that cache is kept per
request tenant; a check about one tenant asked from another tenant's request is not the same entry the first tenant's
role changes refresh.

**Rule**: Check a club other than the request's own with the uncached
`rbacService.userHasAllFeaturesWithEntityManager(em.fork(), userId, features, scope)` (in `account_links`:
`holdsCurrentGrant` in `lib/all-clubs.ts`). Use the cached `userHasAllFeatures` only for the request's own tenant.

**Applies to**: `account_links/services/all-clubs.ts` (`subjectOf().holds`), any new cross-club contributor or hook
that decides access for another club's user.
