# Run: TEST-FI06 widget screenshot flake (#1926)

- **Trigger:** cezar run `ae1784e2-3f47-4a24-978b-5aeabe146455`, issue labelled `cezar` (om-auto-fix-issue).
- **Issue:** #1926 — `TEST-FI06-joined-counter-ui.spec.ts:67` `widget.screenshot()` failed once with
  "Element is not attached to the DOM" (local run during PR #1921).
- **Branch:** `test/issue-1926-fi06-widget-screenshot-flakes`

## Steps

1. Duplicate guard: no other queued/running run for 1926. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Root cause: the platform `DashboardScreen` (`@open-mercato/ui/dist/backend/dashboard/DashboardScreen.js`) reloads its
   layout in an effect keyed on `useOrganizationScopeVersion()` and renders a spinner instead of the widgets while it
   loads. The first backend page after `signInBrowser` has no `om_selected_org`/`om_selected_tenant` cookies, so the
   switcher's answer bumps the scope version (lesson `admin-lists-load-once-scope-seed`) and remounts the
   "Families joined" widget after its counts were visible; the screenshot then held the detached element.
3. Fix (test only): wait for the switcher's answer and its `om_selected_org` cookie, then reload `/backend`; the seeded
   page loads the dashboard once. No assertion weakened.
4. Lesson `admin-lists-load-once-scope-seed` extended with the dashboard case.

## Decisions

- Reload after the cookie rather than retrying the screenshot (`toPass`): it removes the second layout load instead of
  outwaiting it, and matches the lesson's seeding rule.
- No product change: the double layout load on a session's first page is the known, accepted platform behaviour the
  lesson describes; later pages are seeded.

## Files changed

- `packages/app/.ai/qa/tests/people/TEST-FI06-joined-counter-ui.spec.ts`
- `.ai/lessons/admin-lists-load-once-scope-seed.md`
- `.ai/runs/2026-12-23-issue-1926-fi06-widget-screenshot.md`

## Commands and results

- `yarn test:integration:vereino --filter TEST-FI06-joined`: 1 passed (23.5s), exit 0.
- `yarn verify`: all 28 steps passed.
- `yarn guard`: no blocking findings.
- `yarn lessons:check`, `yarn format:check`: clean.

## Open problems / next steps

- None known.
