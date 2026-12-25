# Run: club A's session on club B's address never gets club B data from the API (#1970)

- **Trigger:** cezar `vereino-issue` run (`om-auto-fix-issue`), issue #1970 labelled `cezar` by the owner.
- **Issue / branch:** #1970 / `test/issue-1970-club-a-session-club-b-api`.
- **Spec:** `.ai/specs/2026-11-22-vereino-many-clubs-one-instance.md` (REQ-M01, REQ-M02, TEST-M02 row); source: test coverage review #1960.

## Steps

1. Duplicate guard: no other queued or running run for #1970. Claimed the issue (assignee, `in-progress`, `🤖` claim comment).
2. Read `TEST-M03` (pages only), `TEST-GA05` and the fixtures (`account-links`, `club-domain`, `activities`, `groups`, `people`, `payments`) and `src/proxy.ts` (the `/api` branch never reads the host; only the S8.9 cross-site check).
3. Wrote `packages/app/.ai/qa/tests/club_core/ISSUE-1970-session-on-another-club-host.spec.ts`: a second app process with the club domain (as TEST-M03), two clubs at their own addresses, each with a session of a group, a participant who signs in, a person and a manual charge, all named by a per-club marker.
4. Test 1: club A's administrator, as a bearer token and as the `auth_token` cookie (with `Origin` = club B's address, as from a page there), on club B's host reads `/api/people/persons`, `/api/activities/occurrences` and `/api/payments/charges`: every answer is 200 with club A's record, or a refusal, and names no club B marker (tenant, organization, person, session, charge, member ids and names). A `POST /api/people/persons` there is refused or lands in club A (checked through club B's and club A's own lists).
5. Test 2: club A's member, both ways, on club B's host: `/api/people/me` and `/api/activities/calendar?as=self` name nothing of club B and answer in club A's scope.

## Decisions

- Test only, as the issue asks; no product code changed. The oracle accepts a refusal or club A's data, as the acceptance criteria say, and requires club A's own record whenever an answer is 200 so a 200 from an empty scope cannot pass.
- No new route or inventory entry: the cross-club probe inventory is unaffected.

## Commands and results

- `yarn test:integration:vereino --filter ISSUE-1970`: `2 passed (3.9m)`.
- `yarn verify`: `[verify] all 28 step(s) passed`.
- `yarn guard` (compared with `7eee7848f`): no blocking findings.

## Open problems / next steps

- None. No defect was found: `/api` takes its scope from the session on every club address.
