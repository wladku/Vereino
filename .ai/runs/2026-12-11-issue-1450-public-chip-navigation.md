# Run: public pages — scrollable chip navigation with a Contact entry (#1450)

- **Trigger:** cezar run `e1a05b63-2870-432e-80ba-b5a215bd4f68` (`om-auto-fix-issue`, issue labelled `cezar`), 2026-12-11.
- **Issue:** #1450 (owner-filed, `enhancement`, `priority-low`, `risk-low`).
- **Branch:** `feat/issue-1450-scrollable-chip-navigation`.
- **Spec:** `.ai/specs/implemented/2026-11-14-vereino-parity-navigation-and-naming.md` (REQ-N09 refined; changelog file added).

## Goal

Replace the public header's text tabs with a horizontally scrollable chip row (Club · Sections · Events · Facilities ·
Contact · Sign in), current chip filled and scrolled into view, Contact to `#contact` of P-01 only while the club
publishes its contact, chips ≥ 44 px, labelled landmark "Nawigacja strony klubu", one line on a desktop.

## Steps and decisions

1. Duplicate guard: no other queued/running run for #1450. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Routed as `backend-ui` (public pages) + `testing`; no spec gate: a minor UI change refining an implemented spec, the
   issue carries the full acceptance. No new module, dependency, migration or API contract.
3. `@vereino/ui` `publicNavLinks` (`public-nav.ts`): new order, a `contact` link (`/p/<slug>#contact`, never current)
   driven by a new required `contact: boolean` input, `contact` label key; new pure `scrollCurrentChipIntoView` used as
   the chip row's ref callback (sets `scrollLeft` so the current chip is centred; never scrolls the page, unlike
   `scrollIntoView`). A stable module-level ref callback runs once on mount and keeps the header stateless and the
   100 % coverage reachable without a DOM.
4. `PublicHeader`: the name and the header end share the first row; the chip row sits on its own row under them (fits on
   one line from 768 px; the old one-row desktop layout of #488 could not hold six chips beside a long name). Chip style
   copied from the P-06 section filter (`rounded-full border px-4 min-h-11`, current `bg-primary`).
   `PublicHeaderClub.contact` is optional (`object | null`) so the open-event and enrolment frames, whose club carries no
   contact, show no Contact chip.
5. Catalogs: `.nav.contact` (Contact/Kontakt) and the landmark name ("Club site navigation"/"Nawigacja strony klubu")
   in the five public frame prefixes (club_core, facilities, activities, enrolment, open_events); frames pass the label.
6. Tests: ui unit tests (`public-nav`, `public-header`); older integration tests asserting the header layout updated in
   the same PR (ISSUE-488 geometry: chip row under the name, no scroll from 768 px; TEST-N09: Contact in the expected
   links); new `ISSUE-1450-public-chip-navigation`.

## Files changed

- `packages/ui/src/public/public-nav.ts`, `packages/ui/src/public/public-header.tsx`, their tests
- `packages/app/src/modules/{club_core,facilities,activities,enrolment,open_events}/…` frames and `i18n/{en,pl}.json`
- `packages/app/.ai/qa/tests/club_core/ISSUE-1450-public-chip-navigation.spec.ts` (new), `ISSUE-488-…`, `TEST-N09-…`
- spec REQ-N09 text + changelog file; this run log

## Commands and results

- `yarn workspace @vereino/ui test` — 342 pass, 0 fail, coverage 100 % lines/branches/functions.
- `jest src/__tests__/ui/public-nav-catalogs.test.ts` — 14 passed (the new `contact` key reads the same in the three frames).
- `yarn test:integration:vereino --filter ISSUE-1450` — 1 passed (2.0 m).
- `yarn test:integration:vereino --filter TEST-N09` — 1 passed (1.9 m).
- `yarn test:integration:vereino --filter ISSUE-488` — first run failed: `Error: en light 320 px: room left for the name`
  (my new name-width check ran at every width; at 320 px the name shares its row with the language switcher, as it did
  before this change). The check was limited to ≥ 768 px as in the original test; rerun: 1 passed (2.0 m).
- `yarn guard` — no blocking findings. `yarn verify` — all 27 steps passed.

## Open problems / next steps

None known at the time of writing; see the PR.
