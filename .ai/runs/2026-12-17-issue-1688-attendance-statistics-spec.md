# Run: issue #1688 — spec for attendance statistics (coach and guardian, D-068)

- **Trigger:** Cezar run `21e35c72-623c-49a4-8018-31ec170f0a0a` (`om-auto-fix-issue`, workflow `vereino-issue`), issue labelled `cezar` by the owner.
- **Issue:** https://github.com/wladku/Vereino/issues/1688 (epic E51 #1687; decision D-068 on PR #1689, read from its branch, not edited).
- **Branch:** `docs/issue-1688-attendance-statistics-coach-guardian`.
- **Route:** `spec-pr` (design only; no code).

## Goal

Write `.ai/specs/2026-12-17-vereino-coach-attendance-statistics.md` covering definitions, coach screens, the fading flag, coordinator and administrator views, the guardian's view, computation, access, phasing, and Open Questions with recommended defaults and Ask First items.

## Steps

1. Duplicate guard: no other queued or running run for #1688. The issue author is `OWNER`. Claimed it (assignee, `in-progress`, `🤖` claim comment).
2. Read D-068 from `origin/docs/d068-coach-attendance-stats`, plus D-022, D-054, D-059 and the template `SPEC-000-template.md`. Used `2026-12-16-vereino-participation-declarations.md` as the house style.
3. A read-only subagent mapped the reuse points: session status and settling (`activities_occurrences.status`, `check-off.ts`), `isExcused`, `pzpnAttendanceStatus`, `groups_seasons`, `groups_memberships`, grants, features, spots, vocabulary, the club export and caching.
4. Wrote the spec skeleton and then the full draft (autonomous defaults applied as Open Questions with recommended defaults, the repository convention).
5. A fresh-context subagent reviewed the draft and found 2 High, 5 Medium and 4 Low problems, nothing Critical. All were applied:
   - use `groups.directory` (not the `people`-owned membership contribution);
   - count in `lib` from one row per (session, person) and call `isExcused` itself, so the membership window can be applied and the excused rule is never duplicated;
   - the server does not record unmarked participants as absent: unmarked participants are not counted;
   - unsettled sessions limited to the season;
   - children list, groups of a person, the exact fading cut-off, a season fallback and the 400-day bound are now spelled out;
   - the SZSP override is ignored;
   - reusing the features is now Ask First, and a lawyer-list question was added for the fading flag (Q-ST13);
   - the ward card variant, the treasurer, the adult member in TEST-ST07 and the 403 reasoning were corrected.

## Decisions

- No new table, module, migration or dependency: compute on the fly. The data is small and the indexes exist. Kept counts only if the performance test misses its budget (Q-ST07).
- Reuse the existing features (`activities.reports.view`, `.view_own`, `activities.attendance.declare`) and scope grants. Flagged as Ask First because it widens what those features mean (Q-ST10, Q-ST12).
- Phone pages for all staff roles. The guardian's card goes on the child's page. Nothing notifies anyone.
- Phases: (1) the coach's group view and children list; (2) the Start card, the unsettled list and the staff list of groups; (3) the guardian and member view.

## Files changed

- `.ai/specs/2026-12-17-vereino-coach-attendance-statistics.md` (new)
- `.ai/specs/changelog/2026-12-17-vereino-coach-attendance-statistics/2026-12-17-initial-draft.md` (new)
- `.ai/runs/2026-12-17-issue-1688-attendance-statistics-spec.md` (this log)

## Commands and results

- `yarn spec-questions:check`: valid. `yarn spec-changelogs:check`: valid.
- `yarn verify`: see the PR body for the result.

## Open problems

- D-068 lives on PR #1689 and is not yet on `main`. The spec links it by path.
- Q-ST01…Q-ST11 and Q-ST13 wait for the owner. Q-ST12 (Ask First) needs an explicit yes.

## Next steps

- The owner answers the Open Questions on the spec PR. The phase stories are filed after that.
