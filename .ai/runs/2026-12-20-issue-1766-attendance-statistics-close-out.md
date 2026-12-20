# Run — spec close-out: coach attendance statistics (#1766)

- **Goal and trigger:** cezar run `cdcdd595-f600-41b6-94c1-46e0b513e1d6` (workflow `vereino-issue`, `om-auto-fix-issue`) for issue #1766 (E55-S06, epic #1758, gap analysis P5): close out `.ai/specs/implemented/2026-12-17-vereino-coach-attendance-statistics.md`.
- **Branch:** `docs/issue-1766-coach-attendance-statistics-close-out`.
- **Duplicate guard:** the only other run for #1766 (`e15b1932…`, created later) was cancelled; this run is the earliest.

## Steps

1. Claimed #1766 (assignee, `in-progress`, 🤖 comment naming this run).
2. Gathered evidence on `main`: phase PRs #1708 (phase 1), #1715 (phase 2), #1714 (phase 3); the phase changelog files; `activities/lib/attendance-stats.ts`, `services/attendance-stats.ts`, the four routes under `api/attendance-stats/`, the pages `/club/attendance` and `/club/attendance/groups/[groupId]`, the widgets `club-group-attendance`, `club-attendance-link`, `club-ward-attendance`, `club-own-attendance`; integration tests TEST-ST02, TEST-ST06, TEST-ST07, TEST-ST10; the four isolation probes in `inventory/activities.json`; the defaults comment on #1687 (2026-12-17, issuecomment-7805269532).
3. Ticked AC-ST01…AC-ST08 and the two general criteria, each with its evidence.
4. Open Questions: Q-ST01…Q-ST11 recorded as answered by the defaults applied on #1687; Q-ST12 approved as specified; Q-ST13 left open on the lawyer list (`docs/compliance/legal-verification.md`), blocking production enablement only. Updated the stale verdict and the Q-ST01 risk row.
5. Status set to `Implemented` (precedent: other implemented specs whose lawyer item blocks production enablement only); moved the spec with `git mv` to `.ai/specs/implemented/` and updated every reference to its path (four test header comments, two source header comments, the module README, `docs/compliance/legal-verification.md`) as AGENTS.md requires — comments and docs only, no behaviour change.
6. Added `.ai/specs/changelog/2026-12-17-vereino-coach-attendance-statistics/2026-12-20-issue-1766-close-out.md`.

## Decisions

- Implemented rather than In progress: every phase is on `main` and every criterion is met; Q-ST13 only gates production enablement, as for the guardian account, volunteer duty and open tournaments specs.
- The issue said "touch only this spec"; the path references in other files were updated anyway because AGENTS.md requires every link to a moved spec to be fixed in the same commit. No other spec was touched; the gap analysis keeps its bare file name (a historical record, not a link).

## Commands and results

- `yarn spec-changelogs:check` — valid.
- `yarn spec-questions:check` — valid.
- `yarn verify` — all 28 steps passed.
- `yarn guard` — no blocking findings.
- `yarn test:integration:vereino --filter <ID>` for the four spec files whose header comment changed: TEST-ST02 1 passed (2.6m), TEST-ST06 1 passed (2.9m), TEST-ST07 1 passed (2.8m), TEST-ST10 1 passed (3.1m).

## Open problems / next steps

- Q-ST13 waits for the lawyer (batched list).

## Follow-up run: merge of main (PR #1805, cezar task 8e0caa13)

- Trigger: the PR conflicted with `main` (DIRTY). Merged `origin/main` into the branch (no rebase, no force-push).
- Conflict: `docs/compliance/legal-verification.md`, where `main` had moved the coach substitutions spec link to `implemented/` (#1764) and this PR had moved the Q-ST13 link. Resolution: kept `main`'s L-CS row and this PR's `implemented/` path for Q-ST13. No other link to the old spec path remains outside run logs and changelog files.
- Checks: `yarn spec-changelogs:check`, `yarn spec-questions:check`, `yarn lessons:check` valid; `yarn format:check` 0 unformatted; `yarn guard` no blocking findings; TEST-ST02 1 passed (2.1m), TEST-ST06 1 passed (2.4m), TEST-ST07 1 passed (2.3m), TEST-ST10 1 passed (2.1m).
