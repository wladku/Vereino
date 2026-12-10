# Run: E45-S01 — operator usage statistics spec, D-060 and brief update (#1389)

- **Trigger**: cezar run `f33a52f8` (`vereino-issue`), issue #1389 labelled `cezar` by the owner; epic #1388.
- **Branch**: `docs/issue-1389-operator-usage-statistics`
- **Skill**: `om-auto-fix-issue` (feature route, design only) with the repo-local override.

## Goal

One docs-only PR with three files: the decision record D-060, the product brief update (row D60, the operator's needs) and the Draft spec `.ai/specs/2026-12-09-vereino-operator-usage-statistics.md` with Open Questions and recommended defaults; Ask First items marked for the owner.

## Steps

1. Duplicate guard: no other queued or running run of #1389. Claimed the issue (assignee, `in-progress`, `🤖` claim comment naming this run and worktree).
2. Numbering: D-057 (PRs #1363 and #1368, both use it), D-058 (#1369) and D-059 (#1373) are on open PRs; D-060 is free on `main` and on every open PR.
3. Read the pilot register spec (DD-PR01, DD-PR05, DD-PR06, DD-PR10, REQ-PR03), D-048, D-056 (format), the brief's Decisions, Scope and stakeholders, and the code named in the spec's Related line (club job, count services, operator scope, club tables, CSV pattern, platform charts).
4. Wrote D-060 from #1388's owner decisions and proposed first version.
5. Brief: row D60; a new "Operator" bullet under Target group and stakeholders (the brief had no description of the operator); a Scope line "Added 2026-12-09 (D60)"; the source list names `D-060`.
6. Spec (Draft) following `SPEC-000-template.md`; changelog file `changelog/2026-12-09-vereino-operator-usage-statistics/2026-12-09-initial-draft.md`.

## Decisions

- Recommended extending `pilot_register` instead of a new module (DD-US01): same scope, role, feature, job, e-mail and menu; a new module would duplicate the operator scope and the register status.
- Sign-ins from `users.last_login_at` (DD-US05): "last sign-in ≥ now − N days" is exactly "signed in during the last N days", so no new event or club table is needed; the price is that missed days cannot be rebuilt.
- Long-shaped daily rows (club, day, metric, value) so a metric is added without a migration and "absent" differs from 0.
- No chart dependency: `@open-mercato/ui/backend/charts` ships `LineChart` and `BarChart`. Still listed as Ask First (Q-US13) because the issue asked for it explicitly.
- Status comparison of a past month groups clubs by today's register status: the register keeps no status timeline.
- The stop criterion of PR #1363 is referenced by PR number, not by decision number, because D-057 is claimed by two open PRs.

## Files changed

- `.ai/specs/research/decisions/D-060-operator-usage-statistics.md` (new)
- `.ai/specs/product-brief.md`
- `.ai/specs/2026-12-09-vereino-operator-usage-statistics.md` (new)
- `.ai/specs/changelog/2026-12-09-vereino-operator-usage-statistics/2026-12-09-initial-draft.md` (new)
- `.ai/runs/2026-12-09-issue-1389-operator-usage-statistics-spec.md` (this log)

## Commands and results

- `yarn verify`: all 27 steps passed (exit 0).
- `yarn guard`: no blocking findings.

## Open problems and next steps

- The owner answers Q-US01…Q-US14 on the PR (or the default pass applies them); Q-US01, Q-US03 and Q-US13 need an explicit yes.
- The brief rows D57–D59 of the open PRs #1363/#1368, #1369 and #1373 will conflict textually with D60 at the end of the Decisions table; whichever merges later resolves it by keeping all rows in order.
- After the spec is Ready: file the build stories E45-S02…S04 (phases 1–3).
