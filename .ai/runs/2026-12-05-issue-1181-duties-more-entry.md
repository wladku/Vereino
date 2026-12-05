# Run: issue #1181 — Duties in the member bar's More menu, gated by the club's duties switch

- **Trigger**: cezar task `vereino-issue` (issue labelled `cezar`), run `17e461cc-eb48-4fa8-9d74-5db472a6465b`, skill `om-auto-fix-issue`.
- **Issue**: #1181 (owner-authored, follow-up of #1138; epic E36 #1074). Spec `.ai/specs/2026-12-02-vereino-volunteer-duty-sign-up.md` (REQ-VD10).
- **Branch**: `feat/issue-1181-duties-menu-gate` (renamed from the cezar task branch before the first commit).

## Goal

Members reach `/club/duties` only through the Today tile and the session page. Show "Duties" behind More in the member
bar, but only while the club has duties on (every member holds `duties.use`, so a feature gate alone would show it at
clubs with duties off).

## Steps

1. Duplicate guard (`/api/v1/runs`): only this run for #1181. Claimed the issue (assignee, `in-progress`, `🤖` comment naming the run, worktree and branch).
2. Traced the member bar: `packages/ui/src/member/member-nav.ts` (`MEMBER_MORE_DESTINATIONS`, feature-gated) and the eleven member frames that call `memberNav` with the `GET /api/people/me` profile.
3. `@vereino/ui`: `MemberDestination.clubSwitch` (a key of the new `MemberClubSwitches`), `MemberNavInput` takes `dutiesEnabled`; a new last destination `/club/duties` (`duties.use`, `clubSwitch: 'dutiesEnabled'`), label key `duties`.
4. `people`: new optional DI contract `people.dutiesSwitch` (`services/duties-switch.ts`, read with `hasRegistration`, false without `duties`); `loadMemberProfile` adds `dutiesEnabled`; the route's OpenAPI schema documents it (additive field).
5. `duties`: registers `people.dutiesSwitch` in `di.ts` over `readClubSettings` (its own `duties_settings` row; no cross-module ORM read).
6. Every frame's profile type gains `dutiesEnabled?` and passes it to `memberNav`; `<prefix>.duties` added to the eleven frame catalogs (en "Duties", pl "Dyżury").
7. Found `enrolment.club.nav` missing `invitations` and `declarationShare` (raw keys on enrolment pages for coaches/coordinators); added them, and widened `member-nav-catalogs.test.ts` from five frames to all eleven so the gap cannot return.
8. Integration test `packages/app/.ai/qa/tests/duties/ISSUE-1181-duties-more-entry.spec.ts`.
9. Spec REQ-VD10 sentence + changelog file; lesson `member-more-entry-needs-every-frame-catalog` updated.

## Decisions

- `dutiesEnabled` sits top-level on the profile (next to `paymentsVisible`), as the issue words it; it is not a `club_core` setting, unlike `club.liftsEnabled`.
- Duties goes last in the More table, after Invitations: existing order assertions stay valid, and with duties off by default (`readSettings`: no row = off) no older test (E09-S04 exact More lists) sees a change.
- On `/club/duties` pages More is now the current tab (all More destinations are in `MORE_PATHS`), which matches every other More page; no older test asserts the nav on duties pages.
- Contract: additive response field only (BACKWARD_COMPATIBILITY.md: additive, non-breaking); no new route, migration or feature.

## Files changed

- `packages/ui/src/member/member-nav.ts`, `packages/ui/src/__tests__/member-nav.test.mjs`
- `packages/app/src/modules/people/services/duties-switch.ts` (new), `people/services/member-profile.ts`, `people/api/me/route.ts`
- `packages/app/src/modules/duties/di.ts`
- eleven frames and their profile types (`*ClubFrame.tsx`, `AllClubsFrame.tsx`, `club-client.ts`, `member-client.ts`, `club-profile.ts`, `applications-client.ts`, `open-events-client.ts`)
- `i18n/en.json`, `i18n/pl.json` of account_links, activities, communication, duties, enrolment, facilities, groups, open_events, payments, people, training
- `packages/app/src/__tests__/ui/member-nav-catalogs.test.ts`
- `packages/app/.ai/qa/tests/duties/ISSUE-1181-duties-more-entry.spec.ts` (new)
- `.ai/specs/2026-12-02-vereino-volunteer-duty-sign-up.md`, `.ai/specs/changelog/2026-12-02-vereino-volunteer-duty-sign-up/2026-12-05-issue-1181-more-entry.md`
- `.ai/lessons/member-more-entry-needs-every-frame-catalog.md`

## Commands and results

- `yarn workspace @vereino/ui test`: 319 tests pass, `member-nav.ts` 100 % lines/branches/functions.
- `npx jest src/__tests__/ui/member-nav-catalogs.test.ts`: 58 passed.
- `yarn generate && yarn typecheck`: clean.
- `yarn spec-changelogs:check`, `yarn lessons:check`: valid.
- `yarn test:integration:vereino --filter ISSUE-1181`: 1 passed (1.5m).
- `yarn verify`: all 25 steps passed.
- `yarn guard`: no blocking findings.

## Open problems / next steps

None. CI and review on the PR.
