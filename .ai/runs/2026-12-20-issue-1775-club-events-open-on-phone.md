# Run — #1775 "Open on the phone" header link on the club events list (mockup B-34)

- **Trigger:** cezar `vereino-issue` run (issue labelled `cezar`, 2026-12-19); skill `om-auto-fix-issue` with the repo-local override.
- **Issue / epic:** #1775 (E57-S02), epic #1773; source `.ai/analysis/2026-12-13-mockup-brief-gap-analysis.md` (B-34) and `.ai/analysis/2026-12-19-gap-analysis.md` P7. No spec needed (small UI polish, `direct`).
- **Branch:** `feat/issue-1775-club-events-open-on-phone` (cezar worktree).
- **Goal:** the mockup's header link "Open on the phone" on the panel's club events list, opening the phone view of the same club events.

## Steps

1. Duplicate guard: the only other run for #1775 was cancelled. Claimed the issue (assignee, `in-progress`, `🤖` claim comment naming this run).
2. Read the mockup: `screenClubEventsAdmin` (`docs/ux-concept/mockups/app.ts`) puts `link(t('m.cev.openPhone'), '/club/club-events', 'btn')` into the page head of B-34; wording "Open on the phone" / "Otwórz na telefonie". A plain link, no QR code.
3. Found the panel list in `activities/components/ClubEventsTable.tsx` (DataTable `actions` holds "New club event") and the phone list `/club/club-events` (features `people.self` + `activities.manage`).
4. Added `people.self` to the feature check of `useActivitiesFeatures` (`self`), and an outline button link `club-events-open-on-phone` before "New club event", shown when the user holds both features of the phone page, so nobody is sent to a page that refuses them. New catalog key `activities.clubEvents.actions.openOnPhone` (en, pl).
5. Integration test `ISSUE-1775-club-events-open-on-phone` (administrator, Polish and English text, href, click lands on the phone list with the same event; screenshot for the PR).

## Decisions

- Gate on `activities.manage` and `people.self` (the phone page's `requireFeatures`), not on `activities.view` alone: a panel reader without them would get a refusal.
- Link only, as the mockup shows; no QR code (the issue said "QR or link, as the mockup shows").
- No change to any route, so no isolation inventory change.

## Commands and results

See *Results*. The screenshot taken by the test is attached to the PR.

## Results

- `yarn test:integration:vereino --filter ISSUE-1775` — 1 passed (2.3 min; the test itself 11.9 s), first run.
- `yarn format` — no further changes.
- `yarn verify` — all 28 steps passed.
- `yarn guard` — no blocking findings.

## Open problems / next steps

- None.
