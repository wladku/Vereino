# Run log — #1125 web push phase 3 (reminder pushes and the panel push page)

- **Trigger:** cezar `vereino-issue` run `182017aa-741d-49e7-af91-4e4a59a94419` (issue labelled `cezar`), skill
  `om-auto-fix-issue` with the repo-local override.
- **Issue:** #1125 (E38-S04), epic #1076, spec `.ai/specs/2026-12-02-vereino-web-push-notifications.md` phase 3.
- **Branch:** `feat/issue-1125-web-push-reminders-panel` (from `main` at `b52ca505`).

## Steps

1. Duplicate guard: the only other run for #1125 (`53b740c8`, 2026-12-03) is `done`; it stopped without a claim because
   phase 1 was not merged. Now phase 1 (#1134) and phase 2 (#1137) are merged and the spec is `Ready for
   implementation` (Q-WP11, the panel page, default applied on #1081). Nothing Ask First is new: no dependency, no
   migration, no new API route, no contract change.
2. Claim: assignee, `in-progress`, `🤖` comment naming this run.
3. Slice (a), reminders: `web_push/lib/categories.ts` allow-list entries `people.medical_expiring`,
   `people.medical_expired` (template `medicalReminder`), `activities.szsp_planning_due`, `pilot_register.pilot_ending`
   (template `reminder`), all without parameters, `topic: 'source'`; `shownCategories` now offers `reminders`;
   `lib/push-copy.ts` templates; i18n en/pl. The older API tests that list the offered categories
   (`ISSUE-1123-web-push-api`, `ISSUE-1124-web-push-categories`) now expect `reminders` too.
4. The allow-list registration test (`services/__tests__/allow-list-registered.test.ts`) read only `type: '<id>'`
   literals; `people` registers the medical types through `lifeCycleType('<id>', …)` and `pilot_register` through a
   template constant (`type: PILOT_ENDING_TEMPLATE`). The test now accepts those two shapes too (still read as text).
   A first attempt imported the modules' `notifications.ts` in jest: `lifts` and `pilot_register` pull the whole
   `foundation` index (MikroORM ESM) through their e-mail templates, so it was dropped.
5. Slice (b), panel page: `web_push/backend/profile/push/page.tsx` + `page.meta.ts` (`pageContext: 'profile'`, feature
   `web_push.use`, group "Account" beside the platform's notification preferences), `components/PanelPushSettings.tsx`
   (panel primitives: `SwitchField`, `Button`, `Input`, `LoadingMessage`, `ErrorMessage`, `Notice`), menu item widget
   `web_push.injection.profile-push-menu` on `menu:topbar:profile-dropdown` after
   `notification-preferences-profile-link`. The load/actions of the member section moved into
   `components/use-push-settings.ts`, shared by `ProfilePushSection` and the panel page (rendering of the member
   section unchanged). Icons: the registered names `bell` (page) and `Bell` (menu item).
6. `WebPushClient`: the app-start confirm now also runs on `/backend` pages. Without it a browser subscribed only in the
   panel would never be confirmed and the daily cleanup deletes subscriptions unconfirmed for 60 days. The sign-out hook
   stays on member pages (the panel's sign-out is the platform's, without a hook).
7. Docs: `docs/ops/web-push.md` (categories, panel row); spec changelog file `2026-12-04-issue-1125-phase-3.md`.
8. Tests: unit (`categories`, `push-copy`, allow-list registration); integration `ISSUE-1125-web-push-reminders`
   (TEST-WP07 reminders, test `ISSUE-1125-web-push-07`) and `ISSUE-1125-web-push-panel` (TEST-WP08, test
   `ISSUE-1125-web-push-08`).

## Decisions

- **The spec is not moved to `implemented/` in this PR**, although phase 3 is the last phase: PR #1160 (phase 1 review
  follow-ups, open) edits the same spec file, and the exit gates on staging (a real phone) are not verified by a run.
  The move belongs to the PR that closes those.
- **TEST-WP07 covers medical and SZSP, TEST-WP08 the pilot reminder**, as the spec's TEST-WP08 row pairs the panel page
  with the pilot reminder; together each reminder type is pushed once.
- **Medical reminder text** is its own generic template ("You have a reminder about documents — open Vereino"), the
  others share "You have a reminder — open Vereino" (spec *Security* → content minimisation).

## Commands and results

- `yarn generate` — ok; `yarn typecheck` — ok; `yarn typecheck:qa`, `yarn lint` (0 errors), `yarn format:check`,
  `yarn ds:check` (after replacing `Alert` by `Notice`: `alert-without-style`), `yarn i18n:check-hardcoded --strict`,
  `yarn qa-texts:check`, `yarn spec-changelogs:check` — ok.
- `npx jest src/modules/web_push` — 12 suites, 63 tests passed.
- `yarn test:integration:vereino --filter ISSUE-1125-web-push-07` — `Error: No tests found.`: the filter matches the
  spec file name, not the test title; rerun with `--filter ISSUE-1125-web-push-reminders`.
- `--filter ISSUE-1125-web-push-reminders` — first run failed on the SZSP push's url: `Expected "/club/reports/pzpn"`,
  `Received "/club/reports/pzpn?groupId=…&from=2026-12-14&to=2026-12-20"` (the digest links the filtered list; the
  medical part had passed). Assertion loosened to the path prefix; rerun: `1 passed (1.5m)`.
- `--filter ISSUE-1125-web-push-panel` — `1 passed (1.6m)`. Its screenshots showed a placeholder icon in the profile
  sidebar: `bell-ring` is not in the panel's registered Lucide set. A React element icon then failed
  `settings-prefixes:check` (`cannot read the metadata of /backend/profile/push`: the generator inlines only literal
  metadata), so the page uses the registered name `bell` and the menu item `Bell`; rerun after the fix below.
- `yarn verify` — first run failed at `settings-prefixes:check` (above); after the fix all 25 steps passed.
- `yarn guard` — no blocking findings.

## Open problems / next steps

- The panel's sign-out does not remove the browser's subscription (no hook in the platform sign-out); a shared desktop
  keeps receiving the last user's pushes until that user removes the device. Noted in `docs/ops/web-push.md`.
- After the icon fix: `--filter ISSUE-1125-web-push-panel` — `1 passed (1.5m)`; the screenshots show the bell icon
  in the profile sidebar (desktop and 375 px, en and pl, light and dark).
