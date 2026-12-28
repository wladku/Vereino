# Run: a Help link on the member profile, with treasurer and coordinator guides (#2051)

- **Trigger:** cezar `vereino-issue` run (task `4d33f786`), issue #2051 labelled `cezar` by the owner.
- **Issue:** https://github.com/wladku/Vereino/issues/2051 (gap analysis round 3, P29; owner approval 2026-12-27:
  the link goes on the member profile, not in the menu; Ask First: none).
- **Spec:** none (owner-approved slice of the gap analysis; no contract, schema or module change).
- **Branch:** `feat/issue-2051-help-link-member-profile`.

## Goal

`/club/profile` links the guide of `docs/help/` for the reader's role and language; two new guides (treasurer's first
month, coordinator's launch week) in English and Polish describing only what works on `main`; an integration test
covering the link for two roles.

## Steps

1. Duplicate guard (`/api/v1/runs`): no other run for #2051. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Read `club_core/lib/start-checklist.ts` (`clubHelpHref`), the start checklist widget, `ClubProfilePage.tsx`, the
   member profile's acting contexts (`people/lib/member-rules.ts`) and `docs/help/`.
3. `@vereino/core` `club-help.ts`: `CLUB_HELP_BASE`, `clubHelpLanguage`, `clubHelpIndexHref`, `CLUB_HELP_GUIDES`
   (role → file, administrator > coordinator > treasurer > coach > guardian) and `clubHelpGuideHref`. Moved here
   because two modules now use it (`club_core`, `people`); `club_core`'s `clubHelpHref` and `CLUB_HELP_BASE` stay as
   exports and delegate (no contract change).
4. `people` `ClubProfilePage`: a **Help** section above the password with "Guide for your role" (when the reader holds
   a guided role; a person with wards counts as guardian) and "All guides", both in a new tab; i18n en/pl.
5. Two subagents drafted the guides from the code (each UI text and path verified against the catalogs and page
   metadata; report lists file:line); the coordinator reviewed, reflowed to 120 columns and spot-checked (treasurer's
   second factor in `packages/core/src/roles.ts`, the 14-day widget, the review order).
6. `docs/help/README.md` (table, rule on guide file names) and both language indexes list the new guides.
7. Tests: `packages/core/src/__tests__/club-help.test.mjs` (also fails when a listed guide is missing in a language);
   integration `people/ISSUE-2051-profile-help-link.spec.ts` (treasurer and coordinator, pl and en, 375 px, axe).

## Decisions

- The profile links a guide file directly (the issue asks for "the guide for the reader's role"), so guide names are
  now fixed by `CLUB_HELP_GUIDES`; the README rule says so, and the unit test guards the files.
- A reader without a guided role (member only, facility attendant) gets only "All guides".
- Interface locale (`useLocale`), not the profile's stored preference, picks the language: it is what the reader sees.

## Commands and results

- `yarn workspace @vereino/core test`: 415 pass, 0 fail, coverage 100/100/100.
- `npx jest src/modules/club_core/lib/__tests__/start-checklist.test.ts`: 11 passed.
- `yarn typecheck`: exit 0 (after `yarn generate`).
- `yarn test:integration:vereino --filter ISSUE-2051`: 1 passed (3.0m).
- `yarn verify`: all 21 steps pass (first run up to `secrets:check`, then `--from format:check` after `yarn format`).
- `yarn guard`: no blocking findings.

## Open problems / next steps

- None known. The guides leave out sign-up applications, season plans, course settlements and dashboards (see the
  PR body); add them when a reader asks.
