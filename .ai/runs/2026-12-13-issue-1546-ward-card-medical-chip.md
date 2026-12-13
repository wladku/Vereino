# Run: #1546 — profile ward cards show the medical certificate chip

- **Trigger:** cezar `vereino-issue` run (label `cezar` on #1546), skill `om-auto-fix-issue`.
- **Issue:** https://github.com/wladku/Vereino/issues/1546 (feature, priority-medium, risk-low; no spec needed — mockup under D-031).
- **Branch:** `feat/issue-1546-ward-card-medical-chip`.

## Steps

1. Duplicate guard: no earlier queued/running run for #1546. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. `WardEntry` in `people/components/club/ClubProfilePage.tsx` renders a new `WardMedicalChip` when `ward.medical` is
   present: a "Sports medical certificate:" label and `MedicalStatusTag` from `@vereino/ui`.
3. New i18n key `people.club.profile.wards.medical` (en, pl).
4. New integration test `ISSUE-1546-profile-ward-medical-chip` (375 px, pl + en, axe light/dark).

## Decisions

- The chip's words are the ward page's `people.club.medical.state.*` texts and its tone is `MEDICAL_STATUS_TONE`
  (red error, orange warning, green success) — the same as `MedicalSection` on `/club/wards/[id]` without
  `neutralWhenMissing` (the issue: keep the ward's tone consistent with the ward page; the neutral tone is only for an
  adult outside any group). The test asserts the card's text equals the ward page's status tag.
- Kept the mockup's "label: chip" layout (`<b>med.title:</b> chip`) instead of the roster's "Medical …" words, so the
  chip reads the same as on the ward page.
- No chip without a `medical` block (an older response); the conditional covers it, the real API always sends it.

## Files

- `packages/app/src/modules/people/components/club/ClubProfilePage.tsx`
- `packages/app/src/modules/people/i18n/en.json`, `pl.json`
- `packages/app/.ai/qa/tests/people/ISSUE-1546-profile-ward-medical-chip.spec.ts`

## Commands and results

- `yarn typecheck` — green.
- `yarn test:integration:vereino --filter ISSUE-1546` — 1 passed (2.1 min).
- `yarn verify` — all 27 steps passed.

## Open problems / next steps

- None known.
