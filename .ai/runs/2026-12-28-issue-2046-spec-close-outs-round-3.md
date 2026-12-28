# Run: spec close-outs, round 3 (#2046)

- **Goal and trigger:** cezar `vereino-issue` run (task `73d3cbe9`) on issue #2046 (label `cezar`), gap analysis round 3 section P24 (`.ai/analysis/2026-12-26-gap-analysis-round-3.md`, PR #1967); owner decision of 2026-12-27 recorded in the issue.
- **Issue / branch:** #2046, `docs/issue-2046-spec-close-outs-round-3`.

## Steps

1. Duplicate guard: no other queued or running run for #2046. Claimed the issue (assignee, `in-progress`, `🤖` claim comment).
2. Checked the evidence of every row before ticking: #593 and #1870 closed; PRs #1862, #1931, #1856, #1865, #1866, #1919, #1921, #1922, #1935, #1938, #1829, #1855, #1933 (call-up phase 1, issue #1927) and #1943 (phase 2, issue #1928) merged; each named test file exists under `packages/app/.ai/qa/tests` and its header covers the criterion (axe, 375 px and dark-mode checks in `activities/TEST-FI04`, `people/TEST-FI04`, `FI06`, `FI08`, `activities/TEST-SQ01`, `SQ02`); the squad route is in the `ISSUE-628` isolation inventory.
3. Club management spec: status line without the "open until #593" wording, both generic criteria ticked, `Implemented`, moved to `implemented/`; its relative link to the fixture import spec now goes `../`.
4. Family invitations spec: AC-FI01…FI07 and both generic criteria ticked, `Implemented`, moved to `implemented/`. Q-FI06 noted in the changelog file, not ticked.
5. Match call-up spec (already in `implemented/`): AC-SQ01…SQ06 and both generic criteria ticked; status line names the built phases; the phase 2 device check stays with the owner.
6. Fixture import spec: AC-FI01…04, AC-FI06 and the refusal criterion ticked; stays `In progress` (AC-FI05 paste, Q-FI04, L-FI01).
7. Calendar feed spec: status line says both phases are built; only TEST-CF08 and the lawyer items stay open.
8. Links: every `specs/<name>` path to the two moved specs in files outside `.ai/runs` now points to `specs/implemented/<name>` (38 files). Bare file-name mentions without a path (for example in tables of analysis notes) are not links and stay; the changelog folders keep their names. Run logs keep their links (owner decision).
9. One changelog file per changed spec (`2026-12-28-issue-2046-close-out-round-3.md`).

## Decisions

- Ticked only criteria whose named integration test asserts them; owner and lawyer items (call-up push on a real device, Q-FI06, TEST-CF08, L-CF1…L-CF3, L-FI01) are noted, not ticked.
- Docs only: no code, so no integration test run is needed; the docs checks of `yarn verify` were run (below).

## Commands and results

- `yarn spec-changelogs:check` → `Spec changelogs are valid`
- `yarn spec-questions:check` → `Spec Open Questions are valid`
- `yarn lessons:check` → `Lessons catalog is valid`
- `yarn format:check` → `4725 Vereino file(s), 0 unformatted`
- `yarn guard` → `No blocking findings.`
- `git grep` of the two old paths outside `.ai/runs` → no match left; no script or test names either spec.

## Open problems / next steps

None for this issue.
