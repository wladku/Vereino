# Run: issue #1727 — member-page reads raise "Access denied" in a lapsed club

- **Trigger:** Cezar workflow `vereino-issue`, run `47a8ee58-60af-49b7-930f-3563e45db43c`, on the `cezar` label of #1727 (owner-filed bug, priority-high, risk-low).
- **Branch:** `fix/issue-1727-lapsed-club-access-flash`
- **Spec:** none (bug fix, `direct` route).

## Goal

In a lapsed club the guardian's `/club/profile` and `/club/wards/[personId]` pages send module reads that the club access state refuses with 403. The react-query ones threw the 403, the platform `QueryProvider` raised "Access denied", and that flash replaced the ward page's "saved" flash, so `TEST-PR09` failed under CI load and blocked the merge train.

## Steps

1. Duplicate guard: only this run for #1727. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Root cause: the platform `apiFetch` throws `ForbiddenError` (`status` 403) on a 403 sent without `x-om-forbidden-redirect: 0`; the lapse refusal body has no ACL hints, so `apiFetch` itself flashes nothing, but a react-query `queryFn` that lets the error (or any error with `status` 403) out triggers `QueryCache.onError` → `notifyForbiddenAccess()`. The react-query offenders: `useAbsenceNotices` (activities), `fetchUnreadCount` (communication bell, on every member page, refetched every 60 s), `useMemberGroups` (groups ward widget).
3. Fix: those three reads send `OWN_FORBIDDEN_HEADERS` inside `nullWhenForbidden`; for `null` the absence notices section and the ward groups widget render nothing, the bell shows no count. Reads outside react-query that the issue listed (`account_links/me`, `account_links/link-requests`, `people/member-destinations`, `web_push/config|subscriptions|preferences`) now send the header too, so the refusal is a status their callers already handle; the profile's linked-accounts section hides on a 403 instead of showing its error.
4. Regression: `TEST-PR09` records every 403 on the lapsed profile and ward pages sent without `x-om-forbidden-redirect: 0` and fails on any (timing-independent, unlike the flash).
5. First local `TEST-PR09` run with the new assertion failed (both attempts) on one more loud refusal the issue had not listed: `GET /api/foundation/identity/me` (the profile's "Sign-in methods" list, `foundation/components/IdentityLinks.tsx`, and its twin query in `SecondFactorReset.tsx`, both plain `apiCall` → `ForbiddenError` into react-query). Both queryFns now send `OWN_FORBIDDEN_HEADERS`; the thrown error carries no `status`, so the list shows its own error state. Rerun: passed.
6. Lesson `query-error-with-403-status-raises-platform-toast` gets a "Repeated (#1727)" note (the club access state is a third source of by-design refusals).

## Decisions

- `useAbsenceNotices` reuses `readAbsenceNoticeList` instead of a second copy of the wrapped read.
- A refused section renders nothing rather than an "access denied" message: in a lapsed club the page already explains the state (`/club/lapsed`), and the guardian may not use those modules there.
- No change to the access guard or the platform: the AGENTS.md rule (reads that may answer 403 by design never let it reach react-query) already covers this.

## Files changed

- `packages/app/src/modules/activities/components/club/absence-notice-client.ts`, `AbsenceNoticesSection.tsx`
- `packages/app/src/modules/communication/components/club/notifications-client.ts`, `widgets/injection/club-notifications/widget.client.tsx`
- `packages/app/src/modules/groups/widgets/injection/club-ward-groups/widget.client.tsx`
- `packages/app/src/modules/account_links/components/club/account-links-client.ts`, `ProfileAccountsSection.tsx`
- `packages/app/src/modules/web_push/components/push-client.ts`
- `packages/app/src/modules/foundation/components/IdentityLinks.tsx`, `SecondFactorReset.tsx`
- `packages/ui/src/member/member-destinations.ts` + its unit test
- `packages/app/.ai/qa/tests/pilot_register/TEST-PR09-lapse-rule.spec.ts`
- `.ai/lessons/query-error-with-403-status-raises-platform-toast.md`

## Commands and results

- `yarn generate` → ok; `yarn typecheck` → ok.
- `node --test src/__tests__/member-destinations.test.mjs` (packages/ui) → 5 pass.
- `yarn lessons:check` → valid.
- `yarn test:integration:vereino --filter TEST-PR09`, first run: failed, verbatim:
  `Error: refused reads on the lapsed profile and ward pages without their own refusal handling` … `+   "GET /api/foundation/identity/me",` (fixed in step 5).
- `yarn test:integration:vereino --filter TEST-PR09`, after step 5: `1 passed (2.6m)`.

- Related integration tests, one id per run: `ISSUE-483` 1 passed, `TEST-AN01` 1 passed, `ISSUE-1665` 1 passed, `TEST-S04` 1 passed, `TEST-2F04` 1 passed, `E06-S22` 1 passed, `TEST-GA09` 3 passed.
- `yarn verify`: first run failed at `format:check` (`TEST-PR09-lapse-rule.spec.ts` and `account-links-client.ts` not formatted); `yarn format`, then `yarn verify --from format:check`: all 21 steps passed (the earlier steps had passed on the same code before the format-only change).
- `yarn guard`: no blocking findings.

## Open problems / next steps

- The profile's "Sign-in methods" list shows its own load error in a lapsed club (the route is refused there); whether `foundation/identity/me` should stay open in a lapsed club like the profile itself is an owner decision, not part of this fix.
- PR opened for review; CI and the merge train decide the rest.
