# Run: issue #1770 — Enterprise notes on the usage statistics and operator CRM specs

- **Trigger:** cezar run `c6ba4c42-2823-44f5-b581-83b6ed9ac0aa` (workflow `vereino-issue`), skill `om-auto-fix-issue`.
- **Issue:** #1770 (E55-S10, epic #1758; filed by the owner). Docs only.
- **Branch:** `docs/issue-1770-enterprise-spec-notes`.
- **Specs:** `.ai/specs/2026-12-09-vereino-operator-usage-statistics.md`, `.ai/specs/2026-12-10-vereino-operator-crm.md`.

## Goal

Both specs still place their glue in the public `pilot_register`. The owner decided on 2026-12-18 (#1739) that both
are Enterprise modules. Add a note at the top of each spec saying the build moved to the private Enterprise repository
(D-063) and that the public side is limited to #1750, without copying private content.

## Steps and decisions

1. Duplicate guard: no earlier queued or running run for #1770. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Read D-063, PR #1739 (operator module ids `usage_statistics`, `operator_crm`; `customers` and `feature_toggles` only
   in the Enterprise switch) and PR #1753 (#1750: what stays public: the module id, the `clubUsageCounts.<module>`
   counts, the staging pilot mark).
3. Added one quoted "Moved to Enterprise" note under the status line of each spec, before the `> Related` block. The
   status lines are unchanged (lifecycle state only). The notes contain only facts already public in this repository.
   They name no club.
4. One changelog file per spec (`2026-12-20-issue-1770-enterprise-note.md`).

## Files changed

- `.ai/specs/2026-12-09-vereino-operator-usage-statistics.md`, `.ai/specs/2026-12-10-vereino-operator-crm.md`
- `.ai/specs/changelog/2026-12-09-vereino-operator-usage-statistics/2026-12-20-issue-1770-enterprise-note.md`
- `.ai/specs/changelog/2026-12-10-vereino-operator-crm/2026-12-20-issue-1770-enterprise-note.md`
- this run log

## Commands and results

- `yarn verify`: all 28 step(s) passed.
- `yarn guard`: no blocking findings.

## Open problems / next steps

- None for this issue. The detailed specs themselves live in the private repository (D-063 point 2).
