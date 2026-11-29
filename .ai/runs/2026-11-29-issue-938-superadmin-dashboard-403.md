# Run: superadmin dashboard without the Access denied toast (#938)

- **Trigger:** Cezar run (`om-auto-fix-issue`), issue #938 labelled `cezar` by the owner, 2026-11-29.
- **Issue:** #938, found by the clean-clone timing of #578 (ENG-TEST-19).
- **Branch:** `fix/issue-938-superadmin-dashboard-403`.

## Root cause

The platform superadmin holds every feature but has no person and no club grant. Three dashboard widgets and two
menu counts mount on features alone, but their routes also check a grant that no feature check shows:

| Caller | Route | Grant checked after the features |
|---|---|---|
| "Departure requests" (`people/widgets/dashboard/departure-requests`) | `GET /api/people/departure-requests` | `club_admin` |
| payments widgets (`payments/components/PaymentsDashboardWidget.tsx`) | `GET /api/payments/dashboard` | `club_admin` or `treasurer` |
| "Requests awaiting approval" (`facilities/widgets/dashboard/requests-awaiting-approval`) | `GET /api/facilities/rentals/requests` | facility grant |
| Bank statements / Order campaigns menu counts (`payments/widgets/injection/nav-badges`) | `GET /api/payments/dashboard?only=counts` | as above |
| Requests menu count (`facilities/widgets/injection/nav-badge-requests`) | `GET /api/facilities/rentals/requests` | as above |

Two paths raised the toast: `apiFetch` on a 403 without `x-om-forbidden-redirect: 0` (the menu counts and the
payments read), and the platform `QueryProvider`'s `QueryCache.onError`, which toasts for any react-query error whose
`status` is 403 whatever the headers ("Departure requests" already sent the header and still toasted). The widgets
also showed "Could not load … Try again" for a refusal.

## Decisions

- Client-side fix only: the routes keep failing closed (403 is right for a caller without the grant). Giving the
  superadmin a club grant would be a scope/authorization change (Ask First) and was not needed.
- New shared helper `nullWhenForbidden` + `OWN_FORBIDDEN_HEADERS` in `@vereino/ui` (`admin/forbidden-read.ts`), used
  by three modules (people, payments, facilities), 100 % unit-tested. A widget query resolves a 403 to `null` and
  renders `AccessDeniedMessage` with a catalog text; the menu counts (no react-query) send the header and show no count.
- `POST /api/auth/feature-check 401` on `/login` is not a bug: the platform login page (`auth/frontend/login.tsx`)
  probes for an already active session with `x-om-unauthorized-redirect: 0`; 401 is its answer for a visitor.
- `GET /api/people/me 404` is expected (the superadmin is linked to no person), as the issue says.
- The same pitfall was corrected before in #483, so the rule was promoted to `AGENTS.md` and the lesson
  `query-error-with-403-status-raises-platform-toast` got a "Repeated" entry.

## Files changed

- `packages/ui/src/admin/forbidden-read.ts`, `packages/ui/src/__tests__/forbidden-read.test.mjs`, `packages/ui/src/index.ts`
- `packages/app/src/modules/people/widgets/dashboard/departure-requests/widget.client.tsx`, `people/i18n/{en,pl}.json`
- `packages/app/src/modules/payments/components/PaymentsDashboardWidget.tsx`, `payments/widgets/injection/nav-badges/widget.client.tsx`, `payments/i18n/{en,pl}.json`
- `packages/app/src/modules/facilities/components/requests-client.ts`, `facilities/widgets/dashboard/requests-awaiting-approval/widget.client.tsx`, `facilities/widgets/injection/nav-badge-requests/widget.client.tsx`
- `packages/app/.ai/qa/tests/foundation/ISSUE-938-superadmin-dashboard.spec.ts` (new)
- `AGENTS.md`, `.ai/lessons/query-error-with-403-status-raises-platform-toast.md`

## Commands and results

- Probe run (first draft of the test, recording 4xx): `POST /api/auth/feature-check 401` on `/login`, `GET /api/people/me 404`, and 403 on `departure-requests`, `payments/dashboard`, `payments/dashboard?only=counts`, `facilities/rentals/requests` (`pageSize=5` and `pageSize=1`).
- First test version checked the toast locator after `networkidle` and passed on the original code: the platform toast
  disappears after 3 s (`FlashMessages`). The test now records every toast with a MutationObserver (`page.exposeFunction`).
- Baseline (original widget code, fixed test): `yarn test:integration:vereino --filter ISSUE-938` failed, verbatim:
  `no toast while signing in and landing … + "Access denied: you do not have permission for this. If you need it, ask the club administrator."`
- With the fix: `yarn test:integration:vereino --filter ISSUE-938`: 1 passed (1.1m).
- Older tests of the touched widgets (administrator path): `--filter TEST-C10` 1 passed (1.3m), `--filter TEST-N04` 2 passed (1.5m), `--filter TEST-L05` 1 passed (1.4m).
- `yarn workspace @vereino/ui test`: pass 313, fail 0, coverage 100 % (`forbidden-read.ts` 100/100/100).
- `yarn typecheck`: clean.
- Run-log process note: a baseline attempt with `git checkout main -- <files>` used a stale local `main` and pulled in
  old versions of unrelated files; restored at once with `git checkout HEAD -- packages/app/src/modules` (working
  tree only, nothing committed). The baseline then used `HEAD~1` for the six changed files only.

## Open problems / next steps

- None for the issue. The 403 responses themselves remain (the client cannot know the grant beforehand); they no
  longer surface as a toast or an error box.
