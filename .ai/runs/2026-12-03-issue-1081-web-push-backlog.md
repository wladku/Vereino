# Phase stories for the web push spec (#1081)

- **Date:** 2026-12-03
- **Agent / tool:** Claude Code (Opus 5.5), cezar run `8ceb78ce`, om-auto-fix-issue (post-merge step of the spec story, om-backlog format)
- **Trigger:** cezar picked issue #1081 again after the spec PR #1102 merged (2026-12-03 13:48Z)
- **Spec / issue / branch:** `.ai/specs/2026-12-02-vereino-web-push-notifications.md`, #1081 (epic #1076, decision D-053), branch `docs/issue-1081-web-push-backlog`
- **Status:** completed

## Goal

The issue's last step: "When the spec PR is merged, file one story per phase with `om-backlog` (SDLC labels + `cezar`, epic checklist updated)". The spec, the D-053 record and the brief rows landed in the earlier run (`ef1b86ae`, PR #1102).

## Steps

1. Duplicate guard: no other queued or running run of #1081 (runs `ef1b86ae` and `65ac9110` are done). Claimed #1081 (assignee, `in-progress`, `🤖` claim comment); branch renamed to `docs/issue-1081-web-push-backlog`.
2. Checked that PR #1102 is merged. The spec on `main` was still `Draft` with Q-WP01/Q-WP02 "waiting for the owner", although the defaults were applied on #1081 at 2026-12-03 00:05 and the owner's later comment (09:10) names only Q-WP08 as still open. Recorded the applied defaults in the spec's Open Questions, set `Ready for implementation`, added a changelog file.
3. Searched the tracker for `E38` issues: only the epic #1076 and #1081 exist, nothing to adopt.
4. Filed one story per spec phase in the body format of the previous phase stories (E37-S02…S05, #1111–#1114): epic and spec lines, change, problem, expected outcome with the phase's deliverables, requirements, tests and exit gate, acceptance criteria from the spec's WP-AC list, out of scope, Ask First approvals, open questions and dependencies.
   - #1123 E38-S02 — Phase 1 (`feature`, `priority-medium`, `risk-high`: new dependency, crypto, outbound requests to push services, changes in other modules' surfaces, migration, `cezar`)
   - #1124 E38-S03 — Phase 2 (`risk-medium`)
   - #1125 E38-S04 — Phase 3 (`risk-low`: allow-list entries and one panel page on phase 1's routes)
5. Updated the epic #1076 checklist (S01 ticked, S02–S04 added) and added the E38 rows to `.ai/specs/backlog.md`.

## Decisions

- Stories filed directly with `gh` in the precedent's format rather than through the interactive `om-backlog` confirmation step: the owner's issue text asks for exactly this filing after the merge, and `om-backlog` has no autonomous mode (same as #1080).
- Q-WP01 (the `web-push` dependency) and Q-WP02 count as answered by the default comment of 2026-12-03 00:05 on #1081: the owner commented afterwards and named only Q-WP08 as open. Phase 1 states this in its Ask First section so the implementer and the owner see it.
- Phase 3 depends on phase 1 only (spec); phase 2 and 3 both name #1123.

## Files changed

- `.ai/specs/2026-12-02-vereino-web-push-notifications.md` — status, Open Questions resolutions, verdict
- `.ai/specs/changelog/2026-12-02-vereino-web-push-notifications/2026-12-03-ready-for-implementation.md`
- `.ai/specs/backlog.md` — E38 rows
- `.ai/runs/2026-12-03-issue-1081-web-push-backlog.md` — this log

## Commands and results

See the PR body (checks run before opening it).

## Open problems / next steps

- Next: `om-auto-fix-issue 1123` (phase 1).
- Q-WP08 (privacy notice) stays with the lawyer batch; it blocks production enablement only.
- `.ai/specs/backlog.md` rows sit right after E34-S01, where open PR #1115 (E37 rows) also inserts: whichever merges second needs a one-line conflict resolution.
