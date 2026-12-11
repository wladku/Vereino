# Run: issue 1464 coach attendance compact list

- **Goal and trigger:** cezar `vereino-issue` run (om-auto-fix-issue) for #1464, labelled `cezar`: on a 375 px phone the coach's attendance list (`/club/occurrences/<id>/attendance`) shows one compact block per child and a one-row sticky bar.
- **Issue / PR / branch:** #1464 / (see the PR) / `feat/issue-1464-coach-attendance-compact-list`.

## Steps

1. Duplicate guard: no other queued or running run for 1464. Claimed the issue (assignee, `in-progress`, 🤖 comment naming the run and worktree).
2. Routing: `backend-ui` (member page layout), `direct` delivery (layout of one existing page; no spec, route, contract or migration). Risk low.
3. `ClubAttendancePage.tsx`:
   - Row: `px-3 py-2`, `gap-1`; the name and the tags (expectation, medical) in one wrapping line; guest, notice and "report" lines unchanged.
   - Marks: the platform `SegmentedControl` (Radix radio group, so `role=radiogroup`/`radio`, one choice, arrow keys, labelled by the name as before) as three equal segments (`flex-1 basis-0`), items `min-h-11`, with the platform's own checked look (raised card, semibold); a first version coloured the checked segment with `data-[state=checked]:bg-primary` and used `grid-cols-[…]`, which `ds:check` rejects as arbitrary Tailwind values. The "Clear" button is a 44 × 44 ghost icon button (X, sr-only "Clear — name") beside the segments; its slot is reserved when empty, so the segments do not move.
   - Quick fill ("Expected present — mark" / "All declared present") and its "nothing to fill" hint moved above the list; the sticky bar is `grid grid-cols-2` with "Save" and "Close session" (static flex row from `sm`).
4. New integration test `ISSUE-1464-compact-attendance-rows` (11 rows, 375 × 812, en and pl): every row ≤ 115 px, the three marks on one line and ≥ 44 px, "Clear" ≥ 44 px, the bar buttons on one line and the bar ≤ 70 px, at the page end the last row is above the bar and "Cancel session" above the bottom navigation, no sideways scroll at 375 px, axe clean (platform baseline) in light and dark.

## Decisions

- **Row height "about 110 px":** with the coach's medical tag the tags do not fit beside the name at 375 px ("Hania Kowalska" + "Expected" + "Medical: missing"), so a row is the name line, one tag line and the 44 px marks: 114 px measured (was about 190). The test bound is 115 px. Without a second tag line a row is about 90 px. Truncating the name to keep one line was rejected (the coach must read the full name).
- **`SegmentedControl` instead of styled `Radio` labels:** the platform primitive is a Radix radio group with text inside the radio, so the whole segment is the radio (click, focus ring, name) and no dot has to be hidden. The track border is dropped (`border-0 p-0`) to fit the height bound; the muted track still reads as one control.
- **Quick fill above the list**, not a compact secondary button in the bar: the bar then never wraps, also with the "nothing to fill" hint, in both languages.
- The bar's measured height (`--attendance-actions-height`, #547) stays: it still follows the font size and safe area.

## Commands and results

- `yarn generate`, `yarn typecheck`: ok.
- `yarn test:integration:vereino --filter ISSUE-1464`: first run failed on the locale switch (`<html lang="pl">` with the `en` cookie; the club's default locale wins, fixed as in TEST-C13), then on row height 134 px (tags wrapped, track border) and 116 px; after tightening: 1 passed.
- Older tests that assert this page, each run alone: `E06-S17` 1 passed, `ISSUE-547` 1 passed, `ISSUE-1266` 1 passed, `TEST-083` 2 passed + 2 skipped (its existing `fixme` tests), `E03-S04` 1 passed, `TEST-AN05` 1 passed, `TEST-A20` 1 passed; `ISSUE-1464` again 1 passed.
- `yarn verify`: first run failed at `ds:check` (arbitrary Tailwind values `grid-cols-[…]`, `data-[state=…]:`), fixed; then all 27 steps passed. `yarn guard`: no blocking findings.

## Open problems / next steps

- None known.
