# Run: 44 px touch targets on sign-in, public sign-up consents and charge cards (#1268)

- **Trigger:** cezar `vereino-issue` run `0d6dbe3a`, issue labelled `cezar` (2026-12-06), skill `om-auto-fix-issue`.
- **Spec / issue / branch:** no spec (bug fix, `direct`); #1268; branch `fix/issue-1268-touch-targets` from `main` `7a4a7c24`.

## Goal

Every control on `/login`, each step of the public section sign-up form and `/club/payments` with a payable charge has a
hit area of at least 44 × 44 px at 375 px in both locales, with no visual change beyond larger hit areas (R05.1,
E20-S12 #491).

## Steps

1. Duplicate guard (no other run for #1268), claimed the issue (assignee, `in-progress`, `🤖` comment), renamed the branch.
2. Payments (`ClubPaymentsPage.tsx`): the whole charge card is the checkbox's `<label>`; the checkbox keeps the title
   as its name through `aria-labelledby`, the hint stays its description.
3. Sign-up (`ApplyForm.tsx` `CheckField`): the consent `Label` fills the 44 px row (`flex-1 items-start self-stretch`).
4. Sign-in (`globals.css`, scoped to `.vereino-login-body`): eye button 44 × 44 with negative margins, "Remember me"
   label 44 px high with margins handed back, forgot-password link 44 px high, submit and the tenant banner's "Clear"
   44 px; the platform `AuthFooter` (Terms, Privacy, language select; only on `/login`) likewise. The Vereino privacy
   link and "Another club?" below the form get `inline-flex min-h-11`.
5. Test fixture `undersizedTargets` gets an optional `skip` selector (the call shape stays, so the diff is small next to
   #1230's edit of the same file). New integration test `ISSUE-1268-touch-targets-sign-in-sign-up-payments` measures
   `/login` (plain and with the tenant banner), sign-up steps 1–3 and `/club/payments` in pl and en, checks that a tap on
   a consent's label and anywhere on a charge card toggles it, and saves light/dark screenshots (pl).
6. Lesson `member-touch-targets-measure-the-hit-area` extended (the label must fill the row; sign-in and public pages).

## Decisions

- Text inputs are left out of the new test (`skip`): the issue puts them out of scope.
- The public header (club link, language select) and the sign-up honeypot are left out too: open PR #1230 (#1210) fixes
  them and its `ISSUE-1210-phone-review` test measures them.
- The issue named `SignInClubHeader` for "Wyczyść"; the button is the platform login's tenant banner, fixed by CSS.

## Files changed

- `packages/app/src/modules/payments/components/club/ClubPaymentsPage.tsx`
- `packages/app/src/modules/enrolment/components/public/ApplyForm.tsx`
- `packages/app/src/app/globals.css`, `packages/app/src/app/login/page.tsx`
- `packages/app/src/modules/club_core/components/TwaOtherClubLink.tsx`
- `packages/app/.ai/qa/tests/_fixtures/touch-targets.ts`
- `packages/app/.ai/qa/tests/platform/ISSUE-1268-touch-targets-sign-in-sign-up-payments.spec.ts`
- `.ai/lessons/member-touch-targets-measure-the-hit-area.md`, this log

## Commands and results

- `yarn test:integration:vereino --filter ISSUE-1268`: run 1 failed on my own selector (`/50[.,]00/`, the amount reads
  "50 zł"); run 2 listed the remaining targets (AuthFooter links and select 16/32 px, text inputs, public header,
  honeypot); run 3 after the footer rules and `skip`: 1 passed.
- Before screenshots: the same test against `main`'s sources failed as expected
  (`Expected: >= 43.5, Received: 19.25` for a consent label).
- Related tests after the final build, one id per run: E20-S12, TEST-S04, TEST-J02, TEST-C11, E20-S13, ISSUE-1268 —
  each 1 passed.
- `yarn verify`: all 26 steps passed (lint: two pre-existing warnings in untouched files, no errors).
- `yarn guard`: no blocking findings.

## Open problems / next steps

- None for this issue. Once #1230 merges, the `header` and honeypot exclusions in the new test may be dropped.
