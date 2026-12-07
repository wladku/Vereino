# Run: PR #1255 to merge-ready after the owner's review (issue #1233)

- **Trigger**: cezar run `ab73529a-babd-43c7-9c38-dcb69c6a9518` (`om-auto-fix-pr 1255`), 2026-12-07; the PR conflicted with `main` and carried the owner's architectural review of 2026-12-06 ("revise").
- **Branch**: detached HEAD at `origin/fix/issue-1233-lapsed-club-gdpr-rights`, pushed with `git push origin HEAD:fix/issue-1233-lapsed-club-gdpr-rights` (no force-push, no history rewrite).
- **Spec**: `.ai/specs/implemented/2026-12-01-vereino-pilot-register.md` (REQ-PR12, §8). Ask First items (the `AGENTS.md` exception, the seam `pilotRegisterPublicIntake`, the new error code) approved by the owner on #1233 and #1255 (2026-12-06, "Tak, zgadzam się").

## Steps

1. Duplicate guard: no other queued or running run for #1255/#1233. Claimed the PR (assignee, `in-progress`, 🤖 comment).
2. Merged `origin/main`; one conflict in `AGENTS.md` (the pilot register exception line): `main` moved the guardian account spec to `implemented/`, the PR added the `pilotRegisterPublicIntake` reader; kept both.
3. Review findings:
   - **High** — the ward page: `RIGHTS_PAGE_PATHS` became `RIGHTS_PAGE_PATTERNS` with `^/club/wards/[^/]+$`; its consents (regulations, image, trips, medical) go through `/api/people/guardianships/{id}/consents`, already allowed. TEST-PR09 clicks message page → profile → ward page, unchecks the trips consent and saves at 375 px, pl.
   - **Medium** — spec delta: REQ-PR12, §8 (ward page, owner decision "invitation starts stay open", payment order link gap), the UI row, the guard row (`club_unavailable` and the rights exceptions), the TEST-PR09 row and PR-AC-12; the PR's changelog file names the revision.
   - **Medium** — tests: TEST-PR09 now also covers application confirm, open event submit and confirm, rental submit and verify (each 403 `club_unavailable`, sent during the grace and refused at read-only), the guardian filing a departure request, the administrator withdrawing a consent on a person's behalf, correcting a person, departing two people, recording an erasure request and erasing one, and at `due_for_deletion` a refused write and application plus a correction and a consent withdrawal. Unit tests: `pilot_register/services/__tests__/lapse.test.ts` (`lapsedPageRedirect`, `createPublicIntakeGuard` incl. fail-closed) and `foundation/lib/__tests__/public-intake.test.ts`.
   - **Low** — confirmation links: enrolment and open_events confirm clients (and facilities verify) map 403 `club_unavailable` to a new `unavailable` state with its own message (en/pl).
   - **Low** — payment order links: recorded in §8 as a known gap; follow-up issue filed.
   - **Low** — copy-paste: one helper `assertClubTakesPublicData` (+ `PUBLIC_INTAKE_SERVICE`, `PublicIntakeGuard`) in `foundation/lib/public-intake.ts`, exported from `@/modules/foundation`; `pilot_register/di.ts` registers under the constant.
   - The lawyer items of the review (Q-PR09) need no code.

## Commands and results

- `npx jest src/modules/pilot_register src/modules/foundation/lib/__tests__/public-intake.test.ts` — 113 passed.
- `yarn test:integration:vereino --filter TEST-PR09` — first run failed: `{"reasons":[{"code":"not_left"},{"code":"request_missing"}],"code":"anonymize_blocked"}` (erasure before the departure, with a club request); reordered to depart today, then record a `self` erasure request, as TEST-O03 does. Second run: `1 passed (2.3m)`.
- `yarn verify` — `all 26 step(s) passed`.

## Decisions

- Kept the submit forms' "closed" state for `club_unavailable` (the review accepted it); only the confirmation pages got a dedicated message.
- Did not open the medical date route (`PUT /api/people/persons/{id}/medical`): it records a certificate date, not a right; the medical consent itself goes through the allowed guardianship consents route.

## Files changed

`AGENTS.md` (merge), `packages/app/src/modules/{foundation,pilot_register,enrolment,open_events,facilities}/…`, `packages/app/.ai/qa/tests/pilot_register/TEST-PR09-lapse-rule.spec.ts`, the spec and its changelog file, lesson `public-form-fixtures-republish-the-club`, this log.

## Open problems / next steps

- Payment order links in a read-only club (follow-up issue).
- The lawyer questions listed in the review stay with Q-PR09; the lapse switch stays off.
