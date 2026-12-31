# Run: issue #2131 — empty screens on the phone say who fixes them (P57)

- **Trigger:** cezar `vereino-issue` run `93555f16-3d7c-42e0-a6f6-1bf88f2f9403`, skill `om-auto-fix-issue`.
- **Issue:** #2131 (owner, gap analysis round 5, `.ai/analysis/2026-12-30-gap-analysis-round-5.md` section P57).
- **Branch:** `fix/issue-2131-empty-screens-who-fixes`.
- **Spec:** none (UI text only; spec gate route `direct`).

## Steps

1. Duplicate guard: no other queued or running run for #2131. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Re-checked each P57 reference on `main` (line numbers still match):
   - `groups.club.list.empty` (`ClubGroupsPage.tsx`), `payments.coach.noGroups` (`CoachPaymentsPage.tsx`),
     `activities.club.attendance.empty` (`ClubAttendancePage.tsx`), `activities.club.today.nothingPlanned`
     (Today widget), `groups.club.wardGroups.empty` (guardian's ward groups widget): reworded in `en` and `pl`.
   - `activities.club.contacts.empty`: **left unchanged** — `GuardianContacts.tsx:101` already shows
     `activities.club.contacts.howToShare` ("A guardian switches it on in their profile: …") right under it, so the
     screen already says who fixes it.
3. Wording decisions:
   - Attendance (coach / coordinator): names "the section coordinator or the club administrator", the two roles
     `seesRosterLink` (`activities/lib/attendance-sheet.ts`) says manage the roster.
   - Coach payments: the route lists every group the caller leads, fees or not (`payments/api/group-charges/route.ts`
     header), so the text names only the coordinator who assigns groups, not the treasurer.
   - Groups list: the page is also seen by coordinators (with an empty section), so the text says the coordinator
     "sets up groups and assigns people", true for both readers.
   - Guardian texts (Today, ward groups): "the club office", as P57 proposes.
   - No text names "coach" or "player", so no vocabulary variants (`__instruction`, `__classes`) are needed
     (`glossary:check` 0 problems).
4. Tests: `E06-S17-attendance-quick-close` hardcoded the old attendance text as a regex; it now uses
   `uiText('activities.club.attendance.empty')`, and its `vereino-ui-texts.baseline.json` entry drops 7 → 6.
   `ISSUE-1901-guardian-first-screen` already reads `activities.club.today.nothingPlanned` from the catalog.

## Files changed

- `packages/app/src/modules/{activities,groups,payments}/i18n/{en,pl}.json`
- `packages/app/.ai/qa/tests/activities/E06-S17-attendance-quick-close.spec.ts`
- `packages/app/scripts/vereino-ui-texts.baseline.json`

## Commands and results

- `yarn glossary:check` — 40 catalogs, 0 problems.
- `yarn qa-texts:check` — 0 problems (after lowering the baseline entry).
- `yarn test:integration:vereino --filter E06-S17` — 1 passed (6.4m).
- `yarn test:integration:vereino --filter ISSUE-1901` — 1 passed (6.5m).
- `yarn verify` — all 28 steps passed.
- `yarn guard` — no blocking findings.
- No screenshots: catalog texts only; the two integration tests render the attendance and Today texts in the browser.

## Open problems / next steps

- `docs/ux-concept/README.md:375` still quotes the old attendance text as the concept's wording; it is a design
  concept, not a guide, so it was left as written.
