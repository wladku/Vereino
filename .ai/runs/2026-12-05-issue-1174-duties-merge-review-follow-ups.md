# Run: duties follow-ups from the phase 3 × phase 5 merge review (#1174)

- **Trigger:** cezar `vereino-issue` run (task `3be6eeb9-0899-4c79-a82a-39530ba16037`) on the `cezar` label of #1174, skill `om-auto-fix-issue`.
- **Issue:** #1174 (owner `wladku`, priority-low). **Spec:** `.ai/specs/2026-12-02-vereino-volunteer-duty-sign-up.md` (REQ-VD11, REQ-VD13, REQ-VD16).
- **Branch:** `fix/issue-1174-duties-merge-review-follow-ups`.

## Steps and decisions

1. Duplicate guard: no other queued or running run for #1174. Claimed the issue (assignee, `in-progress`, `🤖` comment naming the run).
2. **Roster-only staff in the cross-session lists (item 1).** Decided to fix rather than record a limit: a cheap batch read exists. Coach grants come from today's coach/assistant memberships, so roster staff without a grant are the session's assigned coach from another group and memberships that start later. `services/open.ts` now checks grants first and, for the session slots no grant covers, reads the caller's memberships once (`groups.directory.membershipsOf` over the sessions' dates) and the session facts; the pure `rosterStaffSessions` (`lib/eligibility.ts`, unit-tested to 100 %) decides. `GET /api/duties/open` and `GET /api/duties/counts` pass the caller's person id. No contract change: same response shapes, more rows for callers who already manage the session through the commands.
3. **Badge and event slots (item 2).** Kept: the row badge counts session slots only; the event slot is listed once in the unfilled view under the event. A badge per part would count one gap several times. Recorded in REQ-VD13.
4. **Take-over version check (item 3).** `duties.signups.take_over` now resolves the slot's target and the caller's access inside `loadTarget`; an outsider gets `null` there, i.e. the same 404 as an unknown id, before the optimistic-lock check. The minor's 403 stays after it (a minor sees the slot).
5. **Nits (item 4).** Stored vs current section of an event slot: no code change; `activities` refuses a section change while the event has a live part (`club_event_section_fixed`) and an event without a planned part has no open slot, so they cannot differ for an open slot — recorded in REQ-VD16 and the `open.ts` header. S-D2 event cards now carry `data-club-event-id` (the occurrence id stays: it is the link target).
6. Spec text for REQ-VD13 / REQ-VD16 and a changelog file.

## Files changed

- `packages/app/src/modules/duties/services/open.ts`, `api/open/route.ts`, `api/counts/route.ts`
- `packages/app/src/modules/duties/lib/eligibility.ts`, `lib/__tests__/eligibility-export.test.ts`
- `packages/app/src/modules/duties/commands/swaps.ts`
- `packages/app/src/modules/duties/components/club/ClubOpenPage.tsx`
- `packages/app/.ai/qa/tests/duties/TEST-VD11-swap-requests.spec.ts`, `TEST-VD13-unfilled-help.spec.ts`
- `.ai/specs/2026-12-02-vereino-volunteer-duty-sign-up.md`, `.ai/specs/changelog/2026-12-02-vereino-volunteer-duty-sign-up/2026-12-05-issue-1174-merge-review-follow-ups.md`

## Commands and results

- `yarn generate` + `yarn typecheck`: green (first typecheck before `generate` failed on missing generated files, and on a `Loaded<DutySlot>` partial passed as `DutySlot[]`, fixed by a `Pick` parameter type).
- `npx jest src/modules/duties`: 4 suites, 68 tests passed; `duties/lib` coverage 100 % in all four metrics.
- `yarn spec-changelogs:check`, `yarn format:check`: green.
- `yarn test:integration:vereino --filter TEST-VD11`, `TEST-VD13`, `TEST-VD16`: 1 passed each.
- `yarn verify`: first run failed at `lint` (2 errors `no-unnecessary-type-assertion` in `services/open.ts`); fixed, `yarn verify --from lint` passed all steps; `yarn typecheck` green again after the fix.

## Open problems / next steps

- None known beyond the PR review.
