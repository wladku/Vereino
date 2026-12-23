# Run: issue #1911 — training outline view filter looks like "New outline" on the phone

- **Trigger:** cezar `vereino-issue` run `9e6dfea0-2866-4ab2-84d9-3c644b7abcc6`, issue labelled `cezar` (2026-12-23).
- **Issue:** #1911 (found in the phone review round 3, #1903).
- **Branch:** `fix/issue-1911-training-outline-filter`.
- **Route:** `debugging` + `backend-ui` (member page UI state); delivery `direct` (bug fix, no spec).

## Goal

On `/club/training/outlines` the selected view filter ("My outlines" / "Sessions" / "All") used the filled
`default` Button variant, the same style as the primary action "New outline"; at 360/375 px both wrap into one
column of buttons and in dark mode both are the same light block. The filter must look like a filter, and
"New outline" must stay the only filled button.

## Steps

1. Duplicate guard: only this run is open for #1911. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Root cause: `OutlinesListPage.tsx` rendered the views as `Button variant={selected ? 'default' : 'outline'}`.
3. Fix: render the views with the platform `SegmentedControl` / `SegmentedControlItem` (the primitive the platform
   names for mutually exclusive view state, and the one the club calendar uses for its My sessions / Section switch),
   items `h-11 px-4` for a 44 px touch target. The selected view is a raised card on a muted track, never the filled
   primary style. Keyboard: Radix radio group (arrow keys, roving tab index); accessible name `training.list.views`.
   `data-testid="training-view-<view>"` stays on each item.
4. Test: `ISSUE-1270-outline-list-order-and-more` (phone, 375 px) now asserts the items are radios, that
   `aria-checked` follows the click, and that the selected view's background differs from "New outline".
   The only other users of `training-view-*` are clicks in that same spec.

## Decisions

- `SegmentedControl` instead of outline buttons with a check mark: the issue names it first, the platform's
  component guide names it for exactly this case, and it reuses an existing primitive (no new UI).
- Polish labels ("Moje konspekty / Terminy / Wszystkie") fit at 360 px in one row; `max-w-full` keeps the track
  inside the column.

## Files changed

- `packages/app/src/modules/training/components/club/OutlinesListPage.tsx`
- `packages/app/.ai/qa/tests/training/ISSUE-1270-outline-list-order-and-more.spec.ts`
- `.ai/runs/2026-12-23-issue-1911-training-outline-filter.md`

## Commands and results

- `yarn test:integration:vereino --filter ISSUE-1270` — 1 passed (1.6 min).
- Screenshots at 375/360 px, light and dark, from a temporary copy of that spec (not committed): the views render
  as one segmented track; "New outline" is the only filled button.
- `yarn verify` — first run failed at `format:check` (`OutlinesListPage.tsx is not formatted`); after `prettier
  --write`, `yarn verify --from format:check` passed; all 21 steps passed.
- `yarn guard` — no blocking findings.

## Open problems / next steps

None known.
