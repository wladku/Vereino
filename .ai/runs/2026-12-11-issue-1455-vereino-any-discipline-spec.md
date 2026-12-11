# Run: #1455 — spec for Vereino in any discipline

- **Trigger:** cezar task `f88309f2` (workflow `vereino-issue`, skill `om-auto-fix-issue` → feature route `om-auto-write-spec`), issue #1455 labelled `cezar`.
- **Issue / spec:** #1455 (opened by the owner); new spec `.ai/specs/2026-12-11-vereino-any-discipline.md` (Draft).
- **Branch:** `docs/issue-1455-vereino-any-discipline`.
- **Route:** `spec-pr` (docs only, design only; no code, no migration).

## Steps

1. Duplicate guard: the runs API listed only this run for #1455. Claimed the issue (assignee, `in-progress`, and a `🤖` claim comment naming this run, worktree and branch).
2. Read `SPEC-000-template.md`, `om-auto-write-spec`, `om-spec-writing`, `.ai/guides/spec-delivery.md`, the Definition of Ready (`SDLC.md`), `BACKWARD_COMPATIBILITY.md` §1–§2, D-064 (E47) and the absence notices spec (house style).
3. A read-only subagent surveyed sections, age categories, levels, activity types, results, recurrence, E47, the product brief and the pilot seed. Findings that shaped the spec:
   - sections have no discipline field; age categories are one club-wide platform dictionary `groups.age_categories` (PZPN list in `groups-rules.ts`) with U-ranges in `groups_age_category_ranges`, allowed only on `team` groups;
   - levels exist only as the free-text `level_label` of a group;
   - activity types are `training, match, sparring, tournament, camp, other`; results exist only as a team score for match and sparring;
   - `FREQ=DAILY` is refused by the shared parser in `@vereino/core` (`recurrence.ts:159`), which facility rentals also use;
   - the SZSP spec had deferred a discipline field (Non-goals, DD-SZ02).
4. Wrote the spec: REQ-AD01…AD13, DD-AD01…AD11, three phases, TEST-AD01…AD13, Open Questions Q-AD01…Q-AD12 with recommended defaults, and two Ask First items (Q-AD10 migrations, Q-AD11 contracts). Checked the error code, feature and event ids against `groups/lib/error-codes.ts`, `club_core/acl.ts`, `club_core/events.ts`, `activities/acl.ts` and `activities/di.ts`, and fixed two names.
5. Added the spec changelog entry.

## Decisions

- Templates are code in `@vereino/core`, copied into the club's dictionaries on first use, so adding a discipline needs no migration (DD-AD03).
- Recommended: one dictionary set per discipline in the club, not per section (DD-AD02, Q-AD02). The existing club dictionary becomes football's with no data move.
- Event types are offered by the template, not enforced by the server, so football clubs see no change (DD-AD06).
- Results are a place and/or a free 40-character value, visible only to staff, the participant and their guardians, with no ranking (brief N01). This keeps them clear of E47 (D-064).
- Daily recurrence is opt-in per caller, so facility rentals keep refusing it (DD-AD10).
- The spec stays Draft. The issue asks for every question to carry a recommended default for the owner, so the questions remain open (as on #1373) rather than being resolved autonomously.
- No rendered mockups: the spec has text mockups, and the PR is design only.

## Files changed

- `.ai/specs/2026-12-11-vereino-any-discipline.md` (new)
- `.ai/specs/changelog/2026-12-11-vereino-any-discipline/2026-12-11-initial-draft.md` (new)
- this run log

## Commands and results

- `yarn spec-questions:check`, `yarn spec-changelogs:check`, `yarn glossary:check`: passed.
- `yarn verify`: see the PR body.

## Next steps

The owner answers Q-AD01…Q-AD12 on the spec PR. After that, the decision session cuts one story per phase.
