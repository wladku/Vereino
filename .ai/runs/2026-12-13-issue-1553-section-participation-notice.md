# Run: issue #1553 — P-02 participation requirements as a notice above the classes

- **Trigger:** cezar `vereino-issue` run (issue labelled `cezar`), skill `om-auto-fix-issue`.
- **Issue:** #1553 (feature, priority-low, risk-low; no spec needed — mock-up P-02 under D-031).
- **Branch:** `feat/issue-1553-p-02-section-page-participation-requirements`.

## Steps

1. Duplicate guard: no other queued/running run for #1553. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Read the mock-up (`docs/ux-concept/mockups/app.ts`, `screenSectionPage`): an `alert info` titled "Participation requirements" /
   "Warunki uczestnictwa" right under the hero, before the classes.
3. `PublicSectionView.tsx`: moved `blocks.conditions` from after the classes to between the header actions and the classes,
   rendered as `Alert` (`status="information"`, `style="light"`) inside a `section` labelled by its `h2`; kept the testid
   `public-block-conditions`. Used `Alert` rather than the deprecated `Notice` primitive.
4. i18n: `club_core.public.conditions.title` now reads "Participation requirements" / "Warunki uczestnictwa" (only caller is this view).
5. Test `E02-S05-public-pages.spec.ts`: the literal `'Warunki'` heading became `uiText('club_core.public.conditions.title')`,
   scoped to the notice, plus checks of the text and that the notice sits above `public-block-classes`.

## Decisions

- Kept an `h2` inside the notice so the page's heading outline (h1 section, h2 blocks) stays intact.
- Reused the existing key (issue allows it); P-01 does not use it.

## Files changed

- `packages/app/src/modules/club_core/components/public/PublicSectionView.tsx`
- `packages/app/src/modules/club_core/i18n/en.json`, `pl.json`
- `packages/app/.ai/qa/tests/club_core/E02-S05-public-pages.spec.ts`

## Commands and results

- `yarn test:integration:vereino --filter E02-S05`: 3 passed (3.8 min), axe light and dark at 375 px, en and pl.
- `yarn verify`: failed at `format:check` (class order in the new `h2`); `yarn format`, then `yarn verify --from format:check`: all steps passed (earlier steps passed in the first run).

## Open problems / next steps

None.
