# Run: #923 — parent lifts, phase 2 (E32-S03): the coach's Transport tab and counts

- **Goal and trigger:** cezar task 5f407d7b (`om-auto-fix-issue 923`, label `cezar`), 2026-11-29: build phase 2 of
  `.ai/specs/implemented/2026-11-28-vereino-parent-lifts.md` (REQ-LF14, REQ-LF15; TEST-LF14, TEST-LF15) and open a
  ready PR; never merge.
- **Issue / spec / branch:** #923 (epic #918) · spec merged in #920, phase 1 in #926 ·
  `feat/issue-923-parent-lifts-transport-tab`.
- **Ask First:** the additive contracts (`occurrenceFacts.declaredPresent`, the spot `vereino:club:sessions:row-badges`,
  `lifts.transport.view` on coach and coordinator) are approved by Q-LF12 (`## Default applied` on #919), as the issue
  records. No migration.

## Steps

1. Claimed #923 (assignee, `in-progress`, `🤖` claim comment naming the worktree and branch).
2. `@vereino/ui` `CalendarList`: an optional `renderItemExtra(item)` slot under a card's badges (unit test).
3. `activities`: `countsAsPresent(kind, row)` in `lib/policy.ts` (unit tests); `occurrenceFacts.declaredPresent(scope,
   sessions[])`; the club calendar puts the spot `vereino:club:sessions:row-badges` on every staff (coach / coordinator)
   card with `{ occurrenceId, occurrenceIds, liftsEnabled }`; the session page's staff spot context gains `liftsEnabled`.
4. `lifts`: feature `lifts.transport.view` (granted to `coach` and `coordinator` in `@vereino/core` `roleCatalogue`);
   pure `lib/transport.ts` (cars, without a lift, open requests, counts; 100 % covered); `services/transport.ts` (grant
   check `coach` → `coordinator` → `club_admin` on the session's group / session / section, 404 otherwise); routes
   `GET /api/lifts/occurrences/{id}/transport` and `GET /api/lifts/transport/counts`; widgets
   `lifts.injection.session-transport` (M-P5 on `vereino:club:occurrence:sections`) and
   `lifts.injection.session-row-badge`; i18n en/pl.
5. Isolation inventory: both routes (coach, coordinator; guardian on the foreign-id probe).
6. Integration tests TEST-LF14, TEST-LF15; spec moved to `implemented/` with its changelog entry.

## Decisions

- **The staff session list is the club calendar's staff cards** (`/club/calendar`, coach and coordinator views); the
  spot hangs on each card through the new `CalendarList` slot, and every card of a list passes all staff ids, so the
  badge widgets share one counts query (one call per list).
- **"Present" follows the declaration kind** (`countsAsPresent`): the coach's mark first (`present` / `late` count,
  `absent` does not); before it, under `absence_only` everyone without a final "no" (a "yes" cannot be declared there,
  so the spec's literal `declared = yes` would never count a training's children), under `confirm` a final "yes".
- **The transport view carries names only:** no phone, pickup place, note or message (the coordinator is not in the
  session's circle); a moved, unconfirmed lift is flagged per passenger (Q-LF09). A request returned to its family
  (LF-D09) is not listed as open; its children still count as without a lift.
- **The badge number** is the present children without a lift in at least one direction (`withoutLift.children`); the
  route also returns `to` and `from`.
- **M-P5 is a "Transport" section**, not a tab: the session page has no tabs; the staff spot stacks sections (like the
  training outline). Directions stack at 375 px, side by side from `md`.
- **Widgets call nothing they would be refused:** both gate on `liftsEnabled` from the member profile, then run
  `POST /api/auth/feature-check` for `lifts.transport.view` before the read (AGENTS.md rule, #926).

## Files changed

`packages/ui/src/member/calendar-list.tsx` (+ test), `packages/core/src/roles.ts` (+ test),
`activities` (`lib/policy.ts` + test, `services/occurrence-facts.ts`, `ClubCalendarPage.tsx`, `ClubSessionPage.tsx`),
`lifts` (`acl.ts`, `lib/transport.ts` + test, `services/transport.ts`, `services/directory.ts`, two routes,
`components/SessionTransport.tsx`, `components/lifts-client.ts`, two widgets, injection table, i18n), QA fixtures
(`lifts.ts`, isolation inventory), TEST-LF14, TEST-LF15, the spec (moved to `implemented/`) and its changelog entry.

## Commands and results

- `yarn generate`, `yarn typecheck`, `yarn typecheck:qa`: clean; `eslint` on the changed files: 0 errors (the remaining
  warnings are in phase 1 widgets).
- Unit: `jest src/modules/lifts/lib src/modules/activities/lib/__tests__/policy.test.ts` (45 passed), `@vereino/core`
  roles test (13 passed), `@vereino/ui` calendar-list test (19 passed).
- Integration, local, one id per run: TEST-LF14 passed (first run); TEST-LF15 failed first —
  `expect(locator).toBeVisible() failed … element(s) not found` for the third card: at 375 px `/club/calendar` opens
  the day view, not the upcoming list — fixed by opening `/club/calendar?range=upcoming`, then passed;
  `VEREINO_ISOLATION_MODULES=lifts … --filter ISSUE-628` passed.
- `yarn verify`: the first run failed at `test` — `Jest: Coverage for branches (97.61%) does not meet
  "./src/modules/lifts/lib/" threshold (100%)` (`transport.ts` lines 75, 101: an agreed request without passenger rows);
  a unit case added, `yarn verify --from test` passed, then one full run: all 24 steps passed. `yarn guard`: no
  blocking findings.
- The first screenshots showed the "en" pass in Polish: the member shell speaks the club's default locale, and the
  `uiText` checks (without `exact`) accept either language, so the test passed in Polish twice. TEST-LF14 now sets the
  club's `defaultLocale` per pass, checks `html[lang]` and a text of that locale (`uiTextIn`), as TEST-C13 does; rerun
  passed. The English car summary became "Cars: 1 · seats: 4" (no plural form).
- Screenshots (Transport section as coach and coordinator in en/pl, the calendar badges) captured from TEST-LF14 /
  TEST-LF15 runs with a temporary, uncommitted screenshot line, attached to the PR.

## Open problems / next steps

- Q-LF04 (notice text and legal basis) with the lawyer; clubs keep `lifts_enabled` off until then.
- With lifts on, every upcoming training whose families arrange nothing in Vereino shows its whole present roster as
  "Without a lift" (the spec's rule); the owner may want the badge only for matches and tournaments, or only once a
  session has an offer or request — a product decision, not built.

## CI fix run (2026-11-29, om-auto-fix-pr on #930)

- Trigger: required check `integration (shard 7/8)` failed on run 46234298516 — `TEST-005 role assignments grant and
  revoke auth roles with the section scope`, both attempts: `Error: {"error":"Cannot grant feature
  lifts.transport.view."}` / `Expected: 201 Received: 403` at `createAccount` (TEST-005-staff-roles.spec.ts:56).
- Cause (real bug, not a flake): phase 2 gave `lifts.transport.view` to `coach` and `coordinator`, but not to
  `club_admin`; the platform refuses a grantor who lacks a feature of the role being granted, so a club administrator
  could no longer create an account for a coordinator or coach. Every other coach/coordinator feature is covered by a
  `<module>.*` wildcard on the administrator.
- Fix: `lifts.transport.view` added to `club_admin` in `packages/core/src/roles.ts` (the transport service already
  admits the `club_admin` grant, and the spec's route table names "coach/coordinator/admin scope"); a roles unit
  assertion added. `main` merged in: already up to date.
- Checks: `yarn workspace @vereino/core test` 191/191 passed, coverage 100 %; TEST-005, TEST-LF14, TEST-LF15 run
  locally (results below).
- Other failed shards of the same run: shard 5 — `TEST-PW02` flaky (passed on retry) and `J-001` failed twice at
  `lookupPerson` (`getByRole('option', { name: /Marek Lis/ })` / `/Ola Nowak/` not found, at two different steps); J-001
  passed locally on this branch and is green on `main`, so it is treated as a CI flake, no change. Shard 6 —
  `TEST-LF03` (phase 1 test): `passengers` came back `['Ida K.', 'Ola K.']` instead of `['Ola K.', 'Ida K.']`; both
  passenger rows of one request are inserted in one transaction with the same `createdAt`, so the
  `orderBy: { createdAt, id }` order follows the random ids. Test bug: TEST-LF03 now compares the names sorted, as
  TEST-LF14 already does (same assertion: both children, circle audience).
- Local results on this branch: TEST-005 2 passed; J-001 1 passed; TEST-LF03 1 passed; TEST-LF14 1 passed; TEST-LF15
  1 passed; `yarn typecheck:qa` exit 0; `qa-texts:check` 0 problems; `yarn guard` no blocking findings.
