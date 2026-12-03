# Phase stories for the volunteer duty spec (#1079)

- **Date:** 2026-12-03
- **Agent / tool:** Claude Code (Opus 5.5), cezar run `90518b3b`, om-auto-fix-issue (post-merge step of the spec story, om-backlog format)
- **Trigger:** cezar picked issue #1079 again after the spec PR #1100 merged
- **Spec / issue / branch:** `.ai/specs/2026-12-02-vereino-volunteer-duty-sign-up.md`, #1079 (epic #1074, decision D-051), branch `docs/issue-1079-volunteer-duty-backlog`
- **Status:** completed

## Goal

The issue's last step: "When the spec PR is merged, file one story per phase with `om-backlog` (SDLC labels + `cezar`, epic checklist updated)". The spec itself landed in the earlier run (`2026-12-02-issue-1079-volunteer-duty-spec.md`, PR #1100).

## Steps

1. Duplicate guard: no other queued or running run of #1079 (the earlier runs `3c291e21` and `89faefaa` are done). Claimed #1079 with a `🤖` claim comment.
2. Checked that PR #1100 is merged. The spec on `main` was still `Draft`: the defaults applied on #1079 (2026-12-03 00:05, Q-VD01…Q-VD03, Q-VD06a, Q-VD06b, Q-VD07…Q-VD11) were not recorded in it; only the owner's Q-VD05 answer was.
3. Recorded the applied defaults in the spec (Open Questions table, phase 1 and phase 5 dependencies, Ask First section, compliance report, verdict) and set the status to `Ready for implementation`, with a changelog file. Q-VD04 (lawyer) stays open and blocks production enablement only.
4. Searched the tracker for `E36` issues: only the epic #1074 and #1079 exist, nothing to adopt.
5. Filed one story per spec phase in the body format of the E37 phase stories (#1111–#1114), each with `feature`, `priority-medium`, a risk label and `cezar`:
   - #1126 E36-S02 — Phase 1: switch, slots, sign-up and withdrawal, privacy, session changes (`risk-medium`)
   - #1127 E36-S03 — Phase 2: templates, `/club/duties`, Today tile (`risk-low`)
   - #1128 E36-S04 — Phase 3: swaps, reminders, unfilled view, help requests (`risk-medium`)
   - #1129 E36-S05 — Phase 4: assignments and the fairness view (`risk-medium`)
   - #1130 E36-S06 — Phase 5: slots on a club event as a whole (`risk-medium`, depends on phase 1 only)
6. Updated the epic #1074 checklist (S01 ticked, S02–S06 added) and added the E36 rows to `.ai/specs/backlog.md`.

## Decisions

- Spec status moved to `Ready for implementation` in this PR so the phase stories meet the Definition of Ready; the defaults were already applied on the issue under the owner's auto-decide rule (2026-11-26), and the owner may still override them.
- Stories filed directly with `gh` in the precedent's format (E37, run `2026-12-03-issue-1080-open-events-backlog.md`) rather than through the interactive `om-backlog` confirmation: the issue asks for exactly this filing after the merge.
- Phase 5 depends on phase 1 only, as the spec's phase list says.
- No pipeline labels and no `in-progress` on the new stories.

## Files changed

- `.ai/specs/2026-12-02-vereino-volunteer-duty-sign-up.md` — status, question resolutions, dependencies
- `.ai/specs/changelog/2026-12-02-vereino-volunteer-duty-sign-up/2026-12-03-defaults-applied-ready.md`
- `.ai/specs/backlog.md` — E36 rows
- `.ai/runs/2026-12-03-issue-1079-volunteer-duty-backlog.md` — this log

## Commands and results

- `yarn spec-changelogs:check` — valid; `yarn lessons:check` — valid; `yarn guard` — no blocking findings (against `c0821dc5`); `yarn format:check` — 3067 files, 0 unformatted.
- Full `yarn verify` not run locally: the change is four Markdown files under `.ai/` and touches no code, test or script; CI runs the gate on the PR.

## Open problems / next steps

- PR #1115 (E37 rows) adds rows at the same place in `.ai/specs/backlog.md`; whichever merges second needs a trivial conflict resolution (keep both blocks, E36 before E37).
- Next: `om-auto-fix-issue 1126` (phase 1).
- Q-VD04 (legal basis and the who-sees-what text) stays with the lawyer batch; it blocks switching duties on at a real club only.
