---
title: "A reach check counts every dated row not ended by today, not only the current ones"
modules: ["people", "groups"]
areas: ["module-data", "debugging"]
topics: ["scope", "dated-rows", "invitation-links"]
---

# A reach check counts every dated row not ended by today, not only the current ones

**Context**: The share scope of an invitation link (IL-D03, `shareSubjectOf` in `people/services/invitation-links.ts`) decides whether everything a guardian's account will reach lies in a coach's or coordinator's reach. Staff roles were already counted from today on (`hasStaffRole`), while guardianships and participant memberships were counted only on today.

**Problem**: Guardianships, memberships and role assignments carry `validFrom`/`validTo`. An account, once activated, keeps reaching a row that starts later, so a check that reads only the rows valid today decides on less than the account will reach. The usual "active today" filter (`validFrom <= today AND (validTo IS NULL OR validTo >= today)`) is right for lists and counters and wrong for such a check.

**Rule**: A check that grants something lasting (an account, a link, a role) on what a person reaches reads every row not ended by today: drop `validFrom <= today`, keep `validTo IS NULL OR validTo >= today`. For participant groups pass `includeLater: true` in the `ParticipantGroupFilter` of the `groups` membership contribution. Lists of who is in a group today keep the "active today" filter. A test covers a row that starts later inside and outside the reach, and one that has ended.

**Applies to**: `people/services/invitation-links.ts` (`shareSubjectOf`, `hasStaffRole`), its callers (the pending list, the coordinator's bulk plan, account creation by a coordinator), `groups/services/membership-contribution.ts`, and any new reach check over dated rows.
