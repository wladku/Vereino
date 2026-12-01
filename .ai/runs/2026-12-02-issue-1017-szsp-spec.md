# Spec for the SZSP copy view and deadline reminders (#1017)

- **Date:** 2026-12-02
- **Agent / tool:** Claude Code (Opus 5.5), cezar run `954dda15`, om-auto-fix-issue → om-auto-write-spec → om-spec-writing
- **Trigger:** cezar picked issue #1017 (label `cezar`, opened by the owner)
- **Spec / issue / branch:** `.ai/specs/2026-12-02-vereino-szsp-copy-view-and-reminders.md`, #1017 (epic #1016, decision D-050 on PR #1015), branch `docs/issue-1017-szsp-copy-reminders-spec`
- **Status:** completed

## Goal

Write the spec for D-050: the "PZPN-certified school" club setting with its level, PZPN event type and subtype on football sessions with rejection warnings, the "Do SZSP" view with "planned" and "copied" marks, and reminders before SZSP's planning, attendance-lock and outline deadlines. Keep Q1 (SZSP dictionary) and Q2 (meaning of "excused") open and blocking, as the issue says.

## Steps

1. Duplicate guard: no other run of #1017 queued or running. Claimed #1017 (assignee, `in-progress`, `🤖` claim comment).
2. Read D-050 from the open PR #1015 and the epic #1016.
3. Mapped the code with an Explore subagent: sessions, series, attendance and declarations in `activities`; groups and roles; club settings in `club_core`; club jobs, dispatch and notifications; training outlines. Found that the PZPN CSV exports of the outlines spec (REQ-O10, `/club/reports/pzpn`) already exist and already map session kind to a PZPN event type and attendance to Obecny/Usprawiedliwiony/Nieobecny.
4. Wrote the spec from `SPEC-000-template.md` with four phases: (1) setting, view, planned mark, planning reminders; (2) type/subtype dictionary and warnings — blocked by Q-SZ01; (3) attendance, copied mark, override, lock reminders — blocked by Q-SZ02; (4) outline reminders.
5. Fresh-context review of the spec by a subagent; findings applied (see Decisions).
6. `yarn spec-questions:check`, `yarn spec-changelogs:check`, `yarn format:check`.

## Decisions

- The view extends the existing `/club/reports/pzpn` page instead of a new route (DD-SZ01) — same actors, filters and grants.
- No sport field exists, so a team belongs to the school through a per-section flag `pzpn_school` (DD-SZ02, Q-SZ05 non-blocking).
- Q1 and Q2 were not defaulted (issue instruction); the other questions of D-050 (Q3, Q4) and the spec's own (Q-SZ05…07) carry the decision's proposals as non-blocking defaults. The migrations are an Ask First item (Q-SZ08) blocking every phase until the owner approves.
- Mark writes reuse `activities.coach` plus the record grant; no new feature IDs (DD-SZ09).
- Reminders are digests per recipient to avoid flooding coordinators (DD-SZ10).
- Spec status stays `Draft`: Q-SZ01, Q-SZ02 and Q-SZ08 are open.
- Review findings applied (fresh-context subagent, 4 High / 7 Medium / 4 Low): dropped the impossible "no group" warning (`group_id` is not null); `match_as_training` now asks to confirm it is no league match, since Vereino has no league/friendly flag; the mark's version is the fingerprint the client saw (not the occurrence `updated_at`, which marks no longer bump); 409 for a single tick, per-session results for bulk; outline reminders also go to the coordinator (D-050 §4); topic falls back to the subtype's proposed topic, then the series name; J-SZ03 rewritten (the session kind lives on the series); versioned fingerprints so phase 2 does not flag old marks; one write path for the school-section flag (the settings command); phase 1 shows the kind without a copy button until Q-SZ01; dropped the partial index; one hourly deadline job instead of two; override 403/404 per the existing pattern and only for children with an attendance row; a "late session" flag; the existing `club-pzpn-*` test ids stay.
- UI mockups were not rendered: the view extends an existing page and the spec carries a text mockup; no browser run was needed for a design-only PR.

## Files changed

- `.ai/specs/2026-12-02-vereino-szsp-copy-view-and-reminders.md` (new)
- `.ai/specs/changelog/2026-12-02-vereino-szsp-copy-view-and-reminders/2026-12-02-initial-draft.md` (new)
- `.ai/runs/2026-12-02-issue-1017-szsp-spec.md` (this log)

## Commands and results

- `yarn spec-questions:check` — "Spec Open Questions are valid"
- `yarn spec-changelogs:check` — "Spec changelogs are valid"
- `yarn guard` — "No blocking findings."
- `yarn verify` not run: the change is three Markdown files under `.ai/`; the two spec steps of the gate were run directly and CI runs the full gate.

## Open problems

- The spec links to D-050, which lands with PR #1015 (still open when this run ended).
- Q-SZ01 and Q-SZ02 need SZSP screenshots from a certified pilot club (owner action on #1016); Q-SZ08 needs the owner's approval of the migrations.

## Next steps

- Owner: answer Q-SZ01/Q-SZ02 with the pilot club, approve the migrations, then file the phase stories (phase 1 and 4 are not blocked by SZSP data).

## Lessons recorded

None.
