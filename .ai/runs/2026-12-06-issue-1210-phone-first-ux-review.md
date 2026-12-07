# Run: phone-first UX review at 375 px of E36–E39 (#1210)

- **Trigger**: cezar run `12d4c8e1-a17c-4cae-8fd2-1fb7693b4fa2`, `om-auto-fix-issue` on issue #1210 (label `cezar`).
- **Branch**: `feat/issue-1210-phone-first-ux-review`
- **Spec**: none (review + CSS/copy fixes; issue scope).

## Goal

Review the screens added since 2026-12-02 at 375 px, in Polish, light and dark: duty slots and `/club/duties` (E36), the
open event sign-up and organiser inbox (E37), push preferences and the prompt (E38), the club switcher and "Wszystkie
kluby" (E39). Fix CSS/copy findings in the PR and file one `cezar` story per screen for the rest. E40 ("Usuń konto")
is out: #1203 had not merged.

## Steps

1. Duplicate guard: no other queued or running run for #1210. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. The issue asked for "the sandbox with the fictional example club". The run rules forbid the owner's sandbox, so the
   review ran on the Testcontainers app (`yarn test:integration:vereino`) with fictional fixture clubs.
3. Wrote `packages/app/.ai/qa/tests/platform/ISSUE-1210-phone-review.spec.ts`. First version was exploratory: for 27
   screens and their open dialogs, sheets and popovers it took screenshots in both schemes and recorded overflow,
   `undersizedTargets`, axe findings of any impact, raw i18n keys, common English words and a keyboard Tab walk.
4. Static check of the four modules' catalogs: no Polish key missing. The only en = pl values are placeholders and
   brand words ("E-mail", "Vereino", "{hours} h"). No hard-coded JSX text.
5. Findings and fixes (all CSS or class-only):
   - The platform `DialogContent` close button is 16 × 16 px and `SheetContent`'s is 32 × 32 px (every dialog and sheet
     of the app). Fix: global rules in `globals.css` give them a 44 px box centred on the same icon.
   - Club switcher "Zmień klub": in dark mode the ghost button's hover put light text on the light club header (axe
     `color-contrast`, serious; the hover stays on after a tap). Fix: the club trigger is a `link` button with its own
     hover colours (`ds:check` refuses a `dark:` override).
   - "Wszystkie kluby": the "Wróć do „Dziś”" link was 20 px high. Fix: `inline-flex min-h-11`, focus indicator.
   - Public header (shown on the open event pages): the platform language select is 32 px high, and "Klub" is 43 px
     wide. Fix: a scoped `min-height` for the select; `min-w-11` for the nav links (`@vereino/ui` `PublicHeader`).
   - Public event page: the "Mapa" link was 39 px wide. Fix: `min-w-11` below `sm`.
6. False positives: the Tab walk reported "traps" that were repeated per-slot buttons and date-input segments. The
   repeated buttons are already tied to their slot's title through `aria-describedby`. The sign-up honeypot is
   `aria-hidden` and `tabIndex=-1`; `undersizedTargets` now skips such elements. Polish letters look odd in the
   screenshots because the server lacks fonts; phones use their own system font.
7. Turned the spec into a regression test: it fails on overflow, targets under 44 px, blocking axe findings (both
   schemes, open dialogs and popovers included) and raw i18n keys. With `REVIEW_OUT` it still saves screenshots.
8. No stories filed: every finding was CSS or class-only and is fixed here.

## Files changed

- `packages/app/src/app/globals.css` — dialog and sheet close buttons; public language select.
- `packages/app/src/modules/account_links/components/club/ClubSwitcher.tsx` — trigger hover colours.
- `packages/app/src/modules/account_links/components/club/AllClubsPage.tsx` — back link 44 px.
- `packages/app/src/modules/club_core/components/public/PublicClubEventView.tsx` — event links 44 px wide on phones.
- `packages/ui/src/public/public-header.tsx` — nav links at least 44 px wide.
- `packages/app/.ai/qa/tests/_fixtures/touch-targets.ts` — skip hidden, untabbable fields.
- `packages/app/.ai/qa/tests/platform/ISSUE-1210-phone-review.spec.ts` — new regression test.
- `.ai/lessons/club-header-button-uses-link-variant.md` — new lesson.

## Commands and results

- Review run 1 (`yarn test:integration:vereino --filter ISSUE-1210`): E36 passed; E37 failed in setup
  (`entry_field_invalid` — a test e-mail built from "Sokół"); fixed the fixture data.
- Review run 2 (`--no-build`, E37–E39): 3 passed; findings as above.
- Review run 3 after the fixes (with build): 4 passed. The only remaining entries were the honeypot (now skipped) and
  "Mapa" (then fixed).
- After turning the spec into a regression test: ISSUE-1210 4 passed (3.2m); ISSUE-488 1 passed (1.9m); TEST-T14 1
  passed (2.3m).
- `yarn verify` failed first at `format:check` (two files; `yarn format`), then at `ds:check`:
  `ClubSwitcher.tsx:35:106 [manual-dark-override] Semantic and status tokens already provide their dark-mode values.`
  The `dark:hover:bg-…` override was replaced by the `link` variant with its own hover colours.
- After that change (fresh build): ISSUE-1210 4 passed (3.5m); TEST-GA08 1 passed (2.0m); `yarn verify` all 20
  steps passed; full `yarn verify` and `yarn guard` before the commit (results in the PR).

## Open problems / next steps

- E40 ("Usuń konto", #1203) is not reviewed; rerun this spec with a screen for it once #1203 merges.
