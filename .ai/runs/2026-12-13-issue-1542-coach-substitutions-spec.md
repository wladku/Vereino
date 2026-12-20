# Run: coach substitutions and coach-hour settlement — spec (#1542)

- **Trigger**: cezar run `a44c51f0` (`vereino-issue`), issue #1542 labelled `cezar` by the owner (decision session 2026-12-13, E05 #24, A05).
- **Branch**: `docs/issue-1542-coach-substitutions-settlement`
- **Skill**: `om-auto-fix-issue` (feature route, design only → `om-auto-write-spec`, `om-spec-writing --autonomous`) with the repo-local override.

## Goal

One docs-only PR with the Draft spec `.ai/specs/implemented/2026-12-13-vereino-coach-substitutions-and-settlement.md` and its changelog file. Every open question gets a recommended default, and the Ask First item is listed for the owner's explicit yes. Nothing is built.

## Steps

1. Duplicate guard: no other queued or running run of #1542. Claimed the issue (assignee, `in-progress`, `🤖` claim comment naming this run, worktree and branch).
2. FR triage: the coordinator-led part of A05 is already built — E06-S13 #95 (absence, coordinator assigns a substitute, history) and E06-S14 #96 (coach units report with CSV and amounts), closed 2026-11-06/07; the product brief says the A05 work "is built". The issue still names parts that do not exist, so the run went ahead. The spec covers only the missing parts: coach-to-coach cover requests with confirmation, who closed a session and late corrections, hours and the monthly summary. It is not a `NO_ACTION_NEEDED` stop.
3. A read-only subagent mapped `activities` (occurrences, substitutions, check-off, coach units, notifications, jobs, phone pages) and `web_push` (allow list). Facts were rechecked by hand: `take_over` requires `leadsGroup`, and `coachCandidateIds` holds the club's coach role holders plus the group leaders.
4. Market research (web): When I Work ("Require Manager Review for Swaps and Drops", one account toggle), Deputy (manager approval optional; in "find replacement" the first to accept gets the shift), Zoho Shifts and Workforce.com (offer vs claim). TeamSnap and Spond publish nothing on coach cover or hours.
5. Wrote the spec (three phases) and its changelog file; `yarn spec-questions:check` and `yarn spec-changelogs:check` pass.
6. A fresh-context subagent reviewed the spec against the code; findings applied (see Decisions).

## Decisions

- The requesting coach stays the session's coach until the substitution is confirmed (DD-CS01). `report_absence` stays unchanged (DD-CS02).
- Confirmation applies the substitution through a helper extracted from `assign_coach`, so the history, the event, the report and the notices are not duplicated (DD-CS05).
- Hours are the calendar length of the `done` sessions the report already counts, shown next to units; units and the REQ-021 amounts are unchanged (DD-CS09). No money is added (N08).
- Review findings applied (two critical, four high, all confirmed in the code first):
  - an expiring request could leave the session with a coach who cannot come and no warning, because the 2-hour warning fires only for sessions without a coach; at a deadline 2 hours before the start an accepted request is now confirmed, and an open one becomes a reported absence (BR-CS4);
  - the `/club` Today tile follows the feature-check and `nullWhenForbidden` rules, and the coordinator may read a request;
  - confirmation uses a helper extracted from `assign_coach`, because that command's `PLAN_KINDS` refuses coaches;
  - one lock order (session, then request); move, departure hand-over and restore are covered;
  - the busy check counts accepted requests, and corrections also count overlapping `done` sessions;
  - reopen's undo restores `completed_*`;
  - hours cover only the sessions the report already counts, so no rows change;
  - the `coach_corrected` value lists its consumers for the BC checklist;
  - the monthly summary has an idempotency marker table with catch-up;
  - factual fixes: DD-14 had already settled units, "substitute for" already exists, the reason limit is 200, and the push categories are named correctly.
  The reviewer recommended splitting phase 1 from phases 2–3; this stays the owner's choice (Q-CS10), with one spec as the default because the issue names one spec file.
- The spec stays Draft with pending Open Questions (the issue says so explicitly). The PR opens ready, like #1463 and #1419.

## Files changed

- `.ai/specs/implemented/2026-12-13-vereino-coach-substitutions-and-settlement.md` (new)
- `.ai/specs/changelog/2026-12-13-vereino-coach-substitutions-and-settlement/2026-12-13-initial-draft.md` (new)
- `.ai/runs/2026-12-13-issue-1542-coach-substitutions-spec.md` (this log)

## Commands and results

- `yarn spec-questions:check`, `spec-changelogs:check`, `glossary:check`, `format:check`, `secrets:check`, `lessons:check` — all pass; `yarn guard` (after commit) — no blocking findings.
- The code steps of `yarn verify` (typecheck, tests, build) were not run: the change is markdown only; CI runs them.

## Open problems / next steps

- The owner answers Q-CS01…Q-CS10 and gives the Ask First yes on Q-CS09; then the spec goes `Ready for implementation` and the phase stories are filed (the issue says not before).
