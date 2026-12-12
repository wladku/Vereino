# Run: fix the single-year age label of a group (#1451)

- **Trigger:** cezar `vereino-issue` run (issue labelled `cezar`), skill `om-auto-fix-issue`.
- **Issue:** #1451 — public group card shows "Wiek 9–9" for a single-year age range.
- **Branch:** `fix/issue-1451-group-card-age-range`.
- **Route:** `debugging` + `backend-ui` (public page labels, i18n); delivery `direct` (bug fix, no spec).

## Steps

1. Duplicate guard: no other queued/running run for #1451. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Confirmed the bug: `ageLabel()` in `club_core/components/public/PublicClasses.tsx` always used `ageRange` when both
   ends were set.
3. Searched the other places that print an age range from `ageFrom`/`ageTo`:
   - the sign-up form's group hint (`enrolment/components/public/public-client.ts` `groupRangeLabel`) — same bug
     ("9–9 lat");
   - the move-children chip (`groups/components/MoveChildrenDialog.tsx` `fitsLabel`) — same bug ("Pasuje do X (9–9 lat)");
   - the admin group list prints no age; the age-category proposal (`GroupPublicForm`) prints a category range, left as is.
4. Fix: one age with its catalog plural form when `ageFrom === ageTo`.
   - `club_core`: the label moved into the pure `groupAgeLabel()` in `club_core/lib/public-page.ts` (uses the existing
     `pluralForm`), new keys `club_core.public.classes.ageExact.{one,few,many,other}` ("Wiek 9 lat" / "Age 9").
   - `enrolment`: `groupRangeLabel(group, t, locale)`, keys `enrolment.public.group.age.*` ("9 lat" / "9 years").
   - `groups`: `fitsLabel(t, locale, …)`, keys `groups.memberships.moveMany.fits.age.*`.
   - Modules may not import each other's `lib`, so enrolment and groups carry a small local `agePluralForm` (component
     files, same pattern as `duties/components/slot-parts.tsx`).
5. Unit tests: `groupAgeLabel` against the real catalogs — equal (pl 1/3/9, en 1/9), range, from-only, to-only, none.

## Decisions

- Polish `other` form (fractions only, never reached by integer ages) reads like `many` ("lat").
- English shows "Age 9" without "years" on the card, matching the issue; the sign-up hint and the chip keep their
  existing "years" wording ("9 years", "1 year").

## Commands and results

- `npx jest src/modules/club_core/lib/__tests__/public-page.test.ts` — 16 passed.
- `yarn verify` — all 21 steps passed (after fixing two `no-unnecessary-type-assertion` lint errors in the new test and one formatting fix in `MoveChildrenDialog.tsx`).
- `yarn test:integration:vereino --filter TEST-L22` — 1 passed (move-children chip still renders a range).

## Open problems / next steps

- None known. No integration test asserts a single-year label; TEST-L22 uses a 6–7 range and is unaffected.
