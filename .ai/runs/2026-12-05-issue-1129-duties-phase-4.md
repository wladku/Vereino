# Run log — issue #1129, volunteer duties phase 4

- **Goal and trigger:** cezar task `430d0ebb-c6da-41bb-b8bd-bd5fba4f7942` (`om-auto-fix-issue`, label `cezar` on #1129):
  implement phase 4 of `.ai/specs/2026-12-02-vereino-volunteer-duty-sign-up.md` — assignments with acceptance and the
  coordinator's fairness view (REQ-VD14, REQ-VD15, TEST-VD14, TEST-VD15).
- **Spec / issue / branch:** spec above (phase 4), issue #1129 (epic #1074, story #1079), branch
  `feat/issue-1129-duty-assignments-fairness` from `main` at `5c80fbe1` (phases 1, 2, 3 and 5 merged; #1128 closed).
- **Approvals checked:** module `duties` and its additive migrations pre-approved by the owner on #1074 (2026-12-02);
  phase 4 adds **no migration** (`assigned_by_person_id`, `expires_at` and the partial index on `expires_at` exist since
  phase 1), no dependency, no sessionless route, no money flow. Q-VD07 (season) and Q-VD11 (12 h, never past the start)
  defaults applied on #1079 (2026-12-03). Q-VD04 (lawyer) gates production enablement only.

## Steps

1. Duplicate guard: no other queued/running run of #1129; an earlier run (`41378578`, 2026-12-03) had stopped without a
   claim because phases 1–3 were not on `main`. Claimed the issue (assignee, `in-progress`, 🤖 comment). The earlier
   run's unpushed local branch `feat/issue-1129-assignments-acceptance-fairness` was left alone; this run uses
   `feat/issue-1129-duty-assignments-fairness`.
2. Pure rules: `lib/rules.ts` — transitions `accept`, `decline`, `expire` (from `proposed` only),
   `assignmentExpiresAt` (`min(start, max(cut-off, assigned + 12 h))`), `assignmentExpired` (deadline or slot start);
   `lib/season.ts` (season 1 Sep–31 Aug, from–to ≤ 400 days, club-zone instants); `lib/families.ts` (union–find of
   guardians sharing a ward, counts, label, order). Unit tests in `lib/__tests__/assignments-fairness.test.ts`;
   `duties/lib` stays at 100 %.
3. Commands (`commands/assignments.ts`): `duties.signups.assign` (slot row lock, the sign-up rules, `proposed`,
   `assigned_by_person_id`, `expires_at`, the person told), `duties.signups.accept` / `.decline` (own assignment only,
   409 `duties_assignment_expired`, the assigner told). `duties.expire_assignments` (`services/assignments.ts`) runs
   first in `duties:tick` and in `yarn mercato duties tick`; system commands may now emit events after the commit.
4. Reads and routes: `GET /api/duties/slots/{id}/candidates`, `POST /api/duties/slots/{id}/assign`,
   `POST /api/duties/signups/{id}/accept|decline`, `GET /api/duties/fairness` (`services/fairness.ts`). The occurrence
   view and `/api/duties/my` gain `expiresAt`; `/api/duties/open` gains `assignmentsWaiting`. Four error codes, four
   notice kinds (e-mail + in-app, en/pl), four events. Isolation probes for every new route.
5. UI: `AssignSheet` (S-D1 and S-D2 **Assign**: name filter, overlap flag), `AssignmentWaiting` (M-D1, M-D2: the
   deadline, **Accept**, **Decline** with a confirm), "Waiting for an answer" tags, S-D4 `/club/duties/fairness`
   (section picker, period with client-side validation, sort control, stacked rows), link from `/club/duties`.
6. Integration tests: TEST-VD14 (API + tick clock + browser), TEST-VD15 (API + browser at 375 px, en/pl, light/dark,
   axe).

## Decisions

- **An unaccepted assignment names the person to staff and to the person only**; other members see the place taken
  without a name — the person never signed up, so showing "Anna K." to other families before she accepts would
  publish an act she did not make (D51, VD-D04).
- **Notices:** `assigned` goes to the person; `accepted`, `declined` and `expired` to the assigner (spec: "the person /
  the assigner"). An assignment made by an account linked to no person has no assigner to tell.
- **Expiry runs before the reminders** in the tick, so a lapsed assignment frees its place before the "still unfilled"
  notice is counted; it also ends an assignment whose slot start came first (a move), as the *Transitions* table says.
- **Accept past the deadline** answers 409 `duties_assignment_expired` until the tick ends it (no write in a refused
  request).
- **Fairness counts:** done = `confirmed`/`swap_requested` whose slot ended (from the sign-up's window snapshot);
  upcoming = the same before the end; `swapped`, `released` as such; an unanswered, declined or expired assignment counts
  nowhere. The period selects sign-ups by the slot's start in the club zone.
- **Families** are read from the section's rosters of today (or the period's last day when it is over); a volunteer of
  the period no longer in a family is listed alone so no duty drops out. The label is the family's distinct last names
  (no child's name, spec *Personal data*).
- **`sectionId` is optional** on the fairness route (defaults to the first section the caller coordinates) and the
  response lists the coordinated sections for the picker; an unknown or other-club section is 404.
- **Assign** shows on a slot with a free place for whoever may edit it (session staff; for an event slot its
  coordinator), the same check as the command's `target.manage`.

## Commands and results

- `npx jest src/modules/duties/lib --coverage` — 82 passed; `families.ts`, `season.ts`, `rules.ts` 100 % on every
  measure (a first run missed the union no-op branch; a test case added).
- `yarn generate` — exit 0. `yarn typecheck`, `yarn typecheck:qa` — exit 0.
- `eslint src/modules/duties …` — first run 34 errors in new files (a ref read during render, `Date.now` in render,
  unnecessary assertions, unused destructured names); fixed, 0 errors (4 warnings, 3 of them pre-existing lines).
- `yarn glossary:check` — first run 1 problem ("zajęcia" in a Polish e-mail lead); fixed, 0 problems.
- `yarn test:integration:vereino --filter TEST-VD14` — first run failed on the test's own assertion:
  `Expected: "duties_invalid_transition" Received: "optimistic_lock_conflict"` (answering an expired assignment with the
  version seen before the tick ended it is a stale version, 409 either way); assertion changed to the 409 status; rerun
  1 passed (1.7m).
- `yarn test:integration:vereino --filter TEST-VD15` — 1 passed (1.6m).
- `yarn verify` — all 25 steps passed.

## Open problems / next steps

- Phase 4 complete; phase 5 already landed (#1130, #1164). The spec moves to `implemented/` when its last open story
  closes (not this PR's call: the status line is left as is).
- Q-VD04 (lawyer) still gates production enablement of duties.
