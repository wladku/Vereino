# Run — exercise library spec close-out (#1767)

- **Goal and trigger:** cezar task `cd01179a-e3e8-40f2-a952-ef09d4caa430` (workflow `vereino-issue`), skill `om-auto-fix-issue` with the repo override, issue #1767 (E55-S07, epic #1758): tick the acceptance criteria of `.ai/specs/2026-12-17-vereino-exercise-library-for-outlines.md` with evidence and set the status or name what keeps it open.
- **Spec / issue / branch:** that spec; #1767; `docs/issue-1767-exercise-library-spec-close-out`.

## Steps

1. Duplicate guard: one other run for #1767 (`4926fd22…`), created after this one and cancelled; claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Read the spec, its changelog files, the gap analysis P5 row and the earlier re-check run `.ai/runs/2026-12-19-issue-1690-exercise-library-status.md`.
3. Matched each criterion to the merged PRs (#1709, #1725, #1735, #1746, #1747, #1748), the integration tests TEST-EX02…EX12 under `packages/app/.ai/qa/tests/training/`, unit tests and files; checked the assertions in the test files.
4. Ticked AC-EX01…AC-EX09 and the two general criteria with evidence; rewrote the stale compliance verdict; added a *Close-out* subsection naming what keeps the spec open; added the changelog file `2026-12-20-issue-1767-close-out.md`.

## Decisions

- Status stays `In progress` (Q-EX16): the Q-EX15 content reviews (football coach, swimming instructor, general set, BR-EX5 second reviewer) and ⚠ L-EX3 are open. The status line itself is unchanged (spec status line rule: it changes only with the state).
- Evidence gaps named honestly in the criteria: the `used`/`newest` orders are proven by the unit test of `compareEntries`, not an integration test; the locked-outline refusal of a load is code evidence (`assertNotLocked`), not a dedicated test; hiding/removal of an outline is covered by the search's `status = 'listed'` filter.

## Files changed

- `.ai/specs/2026-12-17-vereino-exercise-library-for-outlines.md`
- `.ai/specs/changelog/2026-12-17-vereino-exercise-library-for-outlines/2026-12-20-issue-1767-close-out.md`
- this run log

## Commands and results

- `yarn spec-changelogs:check`: valid. `yarn lessons:check`: valid. `yarn guard`: no blocking findings. `yarn format:check`: 0 unformatted. `yarn spec-questions:check`: valid.
- No code changed; integration tests not run (docs only).

## Open problems / next steps

- When the Q-EX15 reviews and ⚠ L-EX3 are recorded: set `Implemented`, move the spec to `implemented/`, fix its links, close #1690.
