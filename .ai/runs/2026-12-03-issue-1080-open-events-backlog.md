# Phase stories for the open tournaments spec (#1080)

- **Date:** 2026-12-03
- **Agent / tool:** Claude Code (Opus 5.5), cezar run `4384e3bf`, om-auto-fix-issue (post-merge step of the spec story, om-backlog format)
- **Trigger:** cezar picked issue #1080 again after the spec PR #1099 merged (2026-12-03 11:06Z)
- **Spec / issue / branch:** `.ai/specs/2026-12-02-vereino-open-tournaments-external-sign-up.md`, #1080 (epic #1075, decision D-052), branch `docs/issue-1080-open-events-backlog`
- **Status:** completed

## Goal

The issue's last step: "When the spec PR is merged, file one story per phase with `om-backlog` (SDLC labels + `cezar`, epic checklist updated)". The spec itself landed in the earlier run (`2026-12-02-issue-1080-open-tournaments-spec.md`, PR #1099).

## Steps

1. Duplicate guard: no other queued or running run of #1080 (the earlier run `0341aaa9` is done). Claimed #1080 with a `🤖` claim comment.
2. Checked that PR #1099 is merged and the spec on `main` is `Ready for implementation` with the owner's answers to Q-OE06, Q-OE07 and Q-OE10 (2026-12-03) and the Q-OE03 default; Q-OE11 (lawyer) blocks production enablement only.
3. Searched the tracker for `E37` issues: only the epic #1075 and #1080 exist, nothing to adopt.
4. Filed one story per spec phase, in the body format of the previous phase stories (E35-S02…S05, #1020–#1023): epic and spec lines, change, problem, expected outcome with the phase's deliverables, requirements, tests and exit gate, acceptance criteria from the spec's AC list, out of scope, Ask First approvals, open questions and the dependency on the previous phase.
   - #1111 E37-S02 — Phase 1: open event set-up (`feature`, `priority-medium`, `risk-medium`, `cezar`)
   - #1112 E37-S03 — Phase 2: public sign-up and the organiser's inbox (`risk-high`: sessionless public routes and children's data)
   - #1113 E37-S04 — Phase 3: entry fees (`risk-high`: money and another module's contract)
   - #1114 E37-S05 — Phase 4: start list, check-in and standings (`risk-medium`)
5. Updated the epic #1075 checklist (S01 ticked, S02–S05 added) and added the E37 rows to `.ai/specs/backlog.md`.
6. Commented the story list on #1080 and released the lock; PR #1115 closes #1080 when it merges.

## Decisions

- Stories filed directly with `gh` in the precedent's format rather than through the interactive `om-backlog` confirmation step: the owner's issue text asks for exactly this filing after the merge, and `om-backlog` has no autonomous mode.
- Every story carries `cezar`; phases 2–4 name their predecessor in "Depends on", so a picker takes them in order (a stacked PR on the previous phase is fine, as in E35).
- No pipeline labels and no `in-progress` on the new stories.

## Files changed

- `.ai/specs/backlog.md` — E37 rows
- `.ai/runs/2026-12-03-issue-1080-open-events-backlog.md` — this log

## Commands and results

- `yarn lessons:check` — valid; `yarn spec-changelogs:check` — valid; `yarn guard` — no blocking findings (against `3a886c16`); `yarn format:check` — 3067 files, 0 unformatted.
- Full `yarn verify` not run locally: the change is two Markdown files under `.ai/` and touches no code, test or script; CI runs the gate on the PR.

## Open problems / next steps

- Next: `om-auto-fix-issue 1111` (phase 1).
- Q-OE11 (legal basis and information text) stays with the lawyer batch; it blocks production enablement of phase 2 only.
