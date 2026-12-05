# Phase stories for the guardian account spec (#1082)

- **Date:** 2026-12-03
- **Agent / tool:** Claude Code (Opus 5.5), cezar run `669ab87a`, om-auto-fix-issue (post-merge step of the spec story, om-backlog format)
- **Trigger:** the owner re-queued #1082 after the spec PR #1103 merged (2026-12-03 16:37 UTC)
- **Spec / issue / branch:** `.ai/specs/2026-12-02-vereino-guardian-account-across-clubs.md`, #1082 (epic #1077, decision D-054), branch `docs/issue-1082-guardian-account-backlog`
- **Status:** completed

## Goal

The issue's last step: "When the spec PR is merged, file one story per phase with `om-backlog` (SDLC labels + `cezar`, epic checklist updated)". The spec itself landed in the earlier run (`2026-12-02-issue-1082-*`, PR #1103).

## Steps

1. Duplicate guard: no other queued or running run of #1082 (the earlier issue run `b1990d01` and the PR runs of #1103 are done). Claimed #1082 with a `🤖` claim comment, `in-progress` and the assignee.
2. The spec on `main` was still `Draft` with the verdict "Blocked": the defaults applied on #1082 on 2026-12-02 21:05 (Q-GA01 yes, Q-GA04 copy the person's own password hash) were not recorded in it. The owner's decision of 2026-12-03 answered Q-GA03 and named only Q-GA02 as still open, so both defaults stand.
3. Recorded the two defaults in the spec (status line, the Q-GA01 note under *Users, Permissions, and Scope*, phase 2 dependency, verdict, Open Questions intro and rows) and set the status to `Ready for implementation`, with a changelog file. Q-GA02 (lawyer) stays open and blocks production enablement only.
4. Searched the tracker for `E39` issues: only the epic #1077 and #1082 exist, nothing to adopt.
5. Filed one story per spec phase in the body format of the E36 phase stories (#1126–#1130), each with `feature`, `priority-medium`, a risk label and `cezar`, no assignee:
   - #1139 E39-S02 — Phase 1: link a second club by its invitation and switch (`risk-high`: new system-scope reads, sessions across tenants)
   - #1140 E39-S03 — Phase 2: password sync and social sign-in (`risk-high`: credential handling)
   - #1141 E39-S04 — Phase 3: "Wszystkie kluby" (`risk-medium`)
   - #1142 E39-S05 — Phase 4: merge and unlink (`risk-high`: account merge)
   - #1143 E39-S06 — Phase 5: club names in notifications (`risk-low`)
6. Updated the epic #1077 checklist (S01 ticked, S02–S06 added) and added the E39 rows to `.ai/specs/backlog.md`.

## Decisions

- Spec status moved to `Ready for implementation` so the phase stories meet the Definition of Ready; the owner may still override the applied defaults.
- Phases 2–5 each depend on the phase 1 exit gate only, as the spec says; the backlog rows name E39-S02 as their dependency.
- Risk labels higher than the E36 precedent for the phases that touch authentication, password hashes and account merge.
- Stories filed directly with `gh` in the precedent's format rather than through the interactive `om-backlog` confirmation: the issue asks for exactly this filing after the merge.

## Files changed

- `.ai/specs/2026-12-02-vereino-guardian-account-across-clubs.md` — status, question resolutions, phase 2 dependency, verdict
- `.ai/specs/changelog/2026-12-02-vereino-guardian-account-across-clubs/2026-12-03-defaults-applied-ready.md`
- `.ai/specs/backlog.md` — E39 rows
- `.ai/runs/2026-12-03-issue-1082-guardian-account-backlog.md` — this log

## Commands and results

See the PR body for the check results (`yarn spec-changelogs:check`, `yarn lessons:check`, `yarn guard`, `yarn format:check`). Full `yarn verify` not run locally: the change is four Markdown files under `.ai/` and touches no code, test or script; CI runs the gate on the PR.

## Open problems / next steps

- The open E36/E37/E38 backlog PRs add rows at the same place in `.ai/specs/backlog.md`; whichever merges later needs a trivial conflict resolution (keep every block, in epic order).
- Next: `om-auto-fix-issue 1139` (phase 1); its PR also adds the Q-GA01 entry to the `AGENTS.md` exception list.
- Q-GA02 (the information to guardians about the shared account) stays with the lawyer batch; it blocks switching `VEREINO_ACCOUNT_LINKS` on in production only.
