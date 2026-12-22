---
title: "A new member More entry needs its label in every member frame catalog and the exact More lists of E09-S04"
modules: ["ui", "people", "groups", "activities", "payments", "facilities", "communication", "training", "duties", "enrolment", "open_events", "account_links"]
areas: ["backend-ui", "testing"]
topics: ["member-nav", "more-menu", "i18n", "member-shell", "integration-tests", "react-hooks-lint"]
---

# A new member More entry needs its label in every member frame catalog and the exact More lists of E09-S04

**Context**: #868 added **Invitations** (`/club/invitations`, feature `people.invitations.share`) to the member bottom
bar's More menu (`MEMBER_MORE_DESTINATIONS` in `packages/ui/src/member/member-nav.ts`). The same run's share dialog
first issued its link from a `useEffect` and kept the latest callback in a ref assigned during render; `yarn lint`
(React Compiler rules `react-hooks/set-state-in-effect` and `react-hooks/refs`) refused both.

**Problem**: Every member frame builds its labels with `memberShellLabels(t, '<module>.<…>.nav')`, so a new key in
`MemberShellLabels` must exist in seven modules' `en.json` and `pl.json` (people, groups, activities, payments,
facilities, communication, training); a missing one shows the raw key on that module's pages only. The feature joins
`MEMBER_NAV_FEATURES`, so every role holding it gets one more More entry, and
`people/E09-S04-member-bottom-bar.spec.ts` asserts the coach's More length and the coordinator's exact More list.

**Rule**: When adding a More destination: add the label key after its neighbour in all seven frame catalogs (both
locales), extend `MEMBER_SHELL_LABEL_KEYS` and the unit tests' label count, and update the exact lists and lengths in
`E09-S04-member-bottom-bar.spec.ts` for every role that gains the feature (its `followEveryEntry` also opens the new
page). For a dialog that must call the server when it opens, issue through `useQuery` with `enabled: open`,
`gcTime: 0` and mount the dialog only while open, and wrap a parent callback the effect calls in
`React.useEffectEvent` — never a ref written during render.

**Update (#1181)**: there are eleven member frames now (also `duties.member.nav`, `enrolment.club.nav`,
`open_events.club.nav`, `account_links.club.nav`); find them with `grep -rln "memberShellLabels(" packages/app/src`.
`enrolment` had missed `invitations` and `declarationShare` unnoticed because `src/__tests__/ui/member-nav-catalogs.test.ts`
checked five frames only; it now checks all eleven, so a new frame joins its `FRAMES` list. An entry whose feature every
member holds (`duties.use`) is gated by a club switch of the member profile instead (`clubSwitch` on
`MemberDestination`, the profile's `dutiesEnabled` passed to `memberNav` by every frame); off by default, so E09-S04's
exact lists do not change.

**Update (#1853)**: the module destinations of #1700 (`people.memberDestination.<id>` in a module's `di.ts`) are not
the way for an entry of the public build: `people/ISSUE-1700-member-destinations.spec.ts` asserts that the public build
declares none, so a DI destination of `activities` turned the club administrator's list into one item and broke it.
A public module's `/club` entry goes into `MEMBER_MORE_DESTINATIONS` as above (fixture import: after "Club events",
`activities.manage`).

**Applies to**: `packages/ui/src/member/member-nav.ts`, the `*ClubFrame.tsx` frames and their `i18n` catalogs,
`packages/app/.ai/qa/tests/people/E09-S04-member-bottom-bar.spec.ts`, client dialogs under `packages/app/src/modules`.
