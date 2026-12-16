# Run: issue #1350 — billing list series link only for staff who can open the series page

- **Trigger:** cezar `vereino-issue` run `33028ccb` (label `cezar` on #1350, 2026-12-09), skill `om-auto-fix-issue`.
- **Issue:** #1350, follow-up of #1305 (#1302); spec `.ai/specs/implemented/2026-12-06-vereino-facility-season-rentals-and-renter-billing.md` (REQ-SR07, TEST-SR08). Owner decision on the issue (2026-12-09): plain text without `facilities.rentals.manage`, checked through `POST /api/auth/feature-check`; cover it in TEST-SR08 with a treasurer session.
- **Branch:** `fix/issue-1350-billing-list-series-link`.

## Steps

1. Duplicate guard: no other run for #1350. Claimed the issue (assignee, `in-progress`, `🤖` claim comment naming this run).
2. `components/BillingListReport.tsx`: `useRentalsManage()` (the module's existing cached feature check in `facilities-client.ts`, wildcard-aware) decides whether the series heading is a `Link` to `/backend/facilities/rentals/series/[id]` or a plain `span`; both keep `data-testid="billing-list-series"`. The heading text moved to `seriesHeading`.
3. TEST-SR08: after the administrator's checks, a treasurer (`signedInStaff`, role `treasurer`) is signed in after this club adds `facilities.reports.view` to its `vereino_treasurer` role (`editRoleFeatures`), signs in through the browser (`switchBrowserUser`), opens the season month and sees the series headings as text with no link to a series page, with no console errors.
4. Spec changelog file `2026-12-09-issue-1350-series-link-by-feature.md`.

## Decisions

- **The test club adds `facilities.reports.view` to its treasurer role; the role catalogue stays unchanged.** The catalogue treasurer (`packages/core/src/roles.ts`) holds none of `facilities.*`, so the issue's "the treasurer holds it" is true only for a club that grants it; changing the catalogue is an ACL change (Ask First) the owner did not ask for. A first attempt with a per-user ACL (`setUserFeatures`) replaced the role features, dropped the member features and made `GET /api/people/me` answer 403 in the console; editing the club's role keeps every treasurer and member feature.
- **Same testid on link and text.** Older assertions on `billing-list-series` keep working; the administrator's check still requires the `href`.
- **Before the feature check answers, the heading is text.** `useRentalsManage` is false until the check returns; the link appears for staff a moment later (no wrong link ever shown).

## Files changed

- `packages/app/src/modules/facilities/components/BillingListReport.tsx`
- `packages/app/.ai/qa/tests/facilities/TEST-SR08-billing-details-and-list.spec.ts`
- `.ai/specs/changelog/2026-12-06-vereino-facility-season-rentals-and-renter-billing/2026-12-09-issue-1350-series-link-by-feature.md`
- this log

## Commands and results


- `yarn test:integration:vereino --filter TEST-SR08`, run 1: failed in the new step — `TypeError: browserContext.addCookies: Invalid URL` (the page was on `about:blank` after `switchBrowserUser`); fixed by taking the origin before switching.
- Run 2: failed at `expect(consoleErrors).toEqual([])` — `Failed to load resource: the server responded with a status of 403 (Forbidden)`, from `GET /api/people/me` (the per-user ACL had dropped the member features); fixed by `editRoleFeatures` on the club's treasurer role.
- Run 3: `1 passed (2.6m)`.
- `yarn verify`: `[verify] all 27 step(s) passed`.

## Open problems

- None. The catalogue treasurer still holds no `facilities.*`; whether treasurers should get `facilities.reports.view` by default is a separate ACL decision, not part of #1350.
