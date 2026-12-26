# Run — #1946 per-child consents on the member profile collapsed by default

- **Trigger:** Cezar `vereino-issue` run `fb69f7a8-47b4-4f28-a3bf-5a5182d0bf33` (label `cezar` on #1946, 2026-12-25).
- **Issue:** #1946 (from phone UX review round 3, #1903, *Larger ideas*). Owner approval recorded in the issue.
- **Branch:** `feat/issue-1946-collapse-per-child-consents`.
- **Spec gate:** `direct` — a UI change on one page; no stored data, route or consent text changes. No spec covers the
  profile jump list (#1468) either.

## Goal

Each child's consents on `/club/profile` (the "Wards and consents" card) start collapsed with a one-line summary; a
child with a consent that needs the guardian's answer starts open; `aria-expanded` and keyboard are right; a link to the
section opens it; the page height before and after at 375 px goes in the PR.

## Steps

1. Duplicate guard: no earlier queued/running run for #1946. Claimed the issue (assignee, `in-progress`, claim comment).
2. Read `ClubProfilePage.tsx`, `ConsentList.tsx`, `ProfileJumpList.tsx` and the tests asserting the ward consent list
   (E06-S22, ISSUE-1005, ISSUE-1468, ISSUE-1546, TEST-L09/L10, TEST-N15).
3. Added `people/lib/ward-consent-summary.ts` (pure) with unit tests: given / total / needs an answer.
4. Added `WardConsentsDisclosure.tsx` and used it in `WardEntry`; two i18n keys in `en.json` and `pl.json`.
5. Added the integration test `ISSUE-1946-profile-ward-consents-collapsed.spec.ts`.

## Decisions

- **"Needs an answer"** = a consent nobody has decided yet (`at` is null: never given nor withdrawn), or an image grant
  that does not count because someone other than the guardian recorded it (BR-I04, #1005 — the list already flags it).
  A withdrawal is an answer. "Given" counts only grants that count.
- **Collapsed content stays in the DOM** with `hidden`, so `aria-controls` always names an element and older tests that
  read the list's text (E06-S22, ISSUE-1005 — both have a ward that needs an answer and so start open anyway) still work.
- **Jump list (#1468):** none of its targets is collapsed (its "Consents" link goes to the guardian's own consents in the
  form, "Wards" to the whole card). Each ward's consent section carries an id (`club-profile-ward-consents-<personId>`)
  and opens when a link points at it or into it — on load with the hash, on `hashchange` and on an in-page link click —
  so a link from the jump list or anywhere else never lands on a closed section. Opening every child's consents when
  "Wards" is tapped would undo the change, so it does not.
- Only the guardian's view of each ward is collapsed; a ward's "My guardians" read-only list is unchanged.

## Files

- `packages/app/src/modules/people/lib/ward-consent-summary.ts` (+ `lib/__tests__/ward-consent-summary.test.ts`)
- `packages/app/src/modules/people/components/club/WardConsentsDisclosure.tsx`
- `packages/app/src/modules/people/components/club/ClubProfilePage.tsx`
- `packages/app/src/modules/people/i18n/en.json`, `pl.json`
- `packages/app/.ai/qa/tests/people/ISSUE-1946-profile-ward-consents-collapsed.spec.ts`

## Commands and results

- `npx jest src/modules/people/lib/__tests__/ward-consent-summary.test.ts`: 6 passed.
- `yarn typecheck` (after `yarn generate`): clean.
- `yarn test:integration:vereino --filter ISSUE-1946`: `1 passed (2.1m)`; it printed
  `ISSUE-1946 profile height at 375 px: collapsed 5523 px, all consents open 5673 px` (one of the two children
  collapsed; the other has a consent that needs an answer and starts open, by design).
- `yarn test:integration:vereino --filter E06-S22 --no-build`: `1 passed (2.6m)` (reads the ward consent list).
- `yarn test:integration:vereino --filter ISSUE-1005 --no-build`: `1 passed (2.5m)` (reads the image club-grant tag).
- `yarn verify`: `[verify] all 28 step(s) passed`.

## Open problems / next steps

- The saving is about 150 px per settled child at 375 px (three consent lines with dates and authors become one line);
  the page stays long mostly because of the other sections. Further shortening is out of this issue's scope.
