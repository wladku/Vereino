---
title: "A coordinator acting on a person is checked with shareActingRole, not authorizeScoped"
modules: ["people", "foundation"]
areas: ["module-data", "umes"]
topics: ["authorize-scoped", "coordinator-scope", "grants", "invitations"]
---

# A coordinator acting on a person is checked with shareActingRole, not authorizeScoped

**Context**: #1847 (family invitations spec phase 2, Q-FI01) let a coordinator create guardian accounts in bulk through `createPersonAccount`, whose check step called `authorizeScoped` with `personTarget`. A coordinator grant names sections (`coordinator: ['sectionId']` in `@vereino/core` `scope.ts`), and a person target carries no section, so adding `'coordinator'` to the allowed kinds would refuse every coordinator with 403 `scope_denied`.

**Problem**: A person belongs to no single section: what a person's account reaches is the set of the wards' groups and the person's own roles and memberships. Inventing a `sectionId` for the target (for example the first ward's section) would let a coordinator act on a guardian whose other child is in another section, which IL-D03 forbids.

**Rule**: For a coordinator (or coach) acting on a person — sharing a link, creating an account — compute the reach from the grants (`shareReach`, or `bulkReach` for the coordinator's sections only), read `shareSubjectOf` in the same transaction under the person's row lock, and require `shareActingRole` to name the expected role; anyone else answers 404 like an unknown id (IL-D04, D-034). Keep `authorizeScoped` for the club administrator and the job context, and pass the coordinator grant only on the call path that the spec approved (here `bulk: true`, stripped by the per-person route).

**Applies to**: `packages/app/src/modules/people/services/person-accounts.ts` (`authorizeCoordinator`), `people/commands/accounts.ts` (`people.persons.share_invitation`), and any later command that lets section or group staff act on a person record.
