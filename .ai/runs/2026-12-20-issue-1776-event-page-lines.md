# Run: #1776 — event page "Tournament · {club}" and "Questions: call the club, {phone}" (E57-S03, mockup P-07)

- **Trigger:** cezar `vereino-issue` run `6441103b-4365-48fb-bb66-ea8d54d9b946` (label `cezar`), skill `om-auto-fix-issue`.
- **Issue:** #1776 (epic #1773, gap analysis P7). **Branch:** `feat/issue-1776-event-page-lines`.
- **Spec gate:** `direct` — UI polish on an existing page, no new contract; the owner filed the story with "no Ask First".

## Steps

1. Duplicate guard: no earlier queued or running run for 1776. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Mockup `docs/ux-concept/mockups/app.ts` `screenPublicEvent`: a small line `occType.tournament · {club name}` above
   the name in the hero, and `p.event.contact` "Questions: call the club, {phone}." as the last small muted line.
3. The public event response already carries `club.contact` (`{ phone } | null`, null without the `contact` block),
   so no API change: `PublicClubEventView` renders the kicker above `<h1>` and, when `club.contact` is set, the
   questions sentence as one `tel:` link (`phoneHref`) after the schedule. The mockup's "Files" list is not built
   (separate owner question 8 of the 2026-12-13 analysis), so the line sits right after the schedule.
4. Catalogs: `club_core.public.clubEvent.kicker` and `club_core.public.clubEvent.questions` in `en` and `pl`
   (wording from the mockup catalogs).
5. Integration test `ISSUE-1776` (fictional KS Victoria): both locales at 375 px with the phone link, then the
   contact block off hides the line; screenshots attached.

## Decisions

- The kicker always says "Tournament", as in the mockup and as the page is named in the spec (P-T1 tournament page).
- The whole sentence is the phone link (as on the lapsed-club page), instead of splitting the catalog text around
  the number, so translators keep one sentence.

## Files

- `packages/app/src/modules/club_core/components/public/PublicClubEventView.tsx`
- `packages/app/src/modules/club_core/i18n/en.json`, `pl.json`
- `packages/app/.ai/qa/tests/club_core/ISSUE-1776-event-page-kicker-and-phone.spec.ts`

## Commands and results

- `yarn generate` + `yarn typecheck`: clean.
- `yarn test:integration:vereino --filter ISSUE-1776`: 1 passed (2.3m); screenshots in both locales, with and
  without the phone.
- `yarn test:integration:vereino --filter TEST-T14` (the page's existing test with axe in light and dark): 1 passed.
- `yarn verify`: all 28 steps passed. `yarn guard`: no blocking findings.

## Open problems / next steps

- None. The mockup's "Files" list on the event page stays an owner question (analysis 2026-12-13, question 8).
