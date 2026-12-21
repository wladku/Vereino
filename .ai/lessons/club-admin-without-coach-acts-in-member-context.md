---
title: "A club administrator without a coach or coordinator grant acts in the member context on /club, never the staff context"
modules: ["activities", "ui", "people"]
areas: ["backend-ui"]
topics: ["member-context", "member-pages", "today-tiles", "staff-scopes"]
---

# A club administrator without a coach or coordinator grant acts in the member context on /club, never the staff context

**Context**: #1803 asked for a hint when "a staff user who leads no group" sees an empty Today tile and calendar. The first attempt keyed the hint on the staff context (`selection.role === 'staff'`) and on the coach tile's fallback for "anyone else acting in the staff context". The reported administrator never reached either branch.

**Problem**: `memberRoles` in `packages/ui/src/member/member-context.ts` offers the staff context only to a person holding a `coach` or `coordinator` grant. A `club_admin`, `treasurer` or `facility_operator` without one acts in the member context: Today's calendar part reads `as: self` and shows "No classes today or tomorrow", and the calendar reads the member side only. A condition on the staff context is dead code for exactly the people it is meant for.

**Rule**: To single out staff who lead no group on a `/club` page, read the profile's acting contexts (`profile.contexts`: a staff grant such as `club_admin`, `treasurer`, `facility_operator`, and neither `coach` nor `coordinator`; `staffWithoutGroup` in `activities/lib/member-session.ts`), not the member-context selection.

**Applies to**: `/club` Today widgets and the club calendar (`activities/widgets/injection/club-today`, `activities/components/club/ClubCalendarPage.tsx`), and any member page that branches on who is staff.
