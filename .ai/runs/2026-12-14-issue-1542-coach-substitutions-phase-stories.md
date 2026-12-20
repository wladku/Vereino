# Run: file the phase stories of the coach substitutions spec (#1542)

- **Trigger:** cezar run `8e4933fb-47da-451f-930d-842a419a6de9` (workflow `vereino-issue`, `om-auto-fix-issue 1542`), 2026-12-14.
- **Issue:** #1542 (spec story, E05 #24, A05). **Spec:** `.ai/specs/implemented/2026-12-13-vereino-coach-substitutions-and-settlement.md` (landed in PR #1555, already `Ready for implementation`).
- **Branch:** `docs/issue-1542-coach-substitutions-phase-stories`.

## Goal

The issue's last "Done when" item: phase stories are filed only after the owner's answers are recorded. The owner answered on 2026-12-13 (Q-CS01…Q-CS08 defaults, Q-CS09 Ask First approved, Q-CS10 one spec) and asked to record the answers and then file the phase stories. PR #1555 recorded the answers and set the spec `Ready for implementation`, but referenced the issue with `Refs`, so #1542 stayed open with no phase stories. This run files them and closes the spec story.

## Steps

1. Duplicate guard: the other runs for 1542 (`a44c51f0…`, the spec run; `b0dbbdc7…`, the PR #1555 decision run) are `done`; no earlier queued or running run.
2. Read the issue, its comments (owner decision 2026-12-13) and the spec on `main`: status `Ready for implementation`, three phases in *Implementation Phases*.
3. Searched the tracker for existing phase stories of this spec: none.
4. Renamed the task branch and claimed #1542 (assignee, `in-progress`, 🤖 claim comment naming this run).
5. Filed one story per phase, in the format of the earlier phase stories (#1501…#1503): backlog source, spec story, dependency, change with the requirements and acceptance criteria it closes, the owner's approval scope, out of scope, acceptance (exit gate, tests, reruns, `yarn verify`):
   - #1581 — Phase 1: a coach asks for cover and a colleague takes it (REQ-CS01…CS04, CS09).
   - #1582 — Phase 2: who closed the session and late coach corrections (REQ-CS05, CS06).
   - #1583 — Phase 3: hours in the coach units report and the monthly coach summary (REQ-CS07, CS08).
6. Opened a docs PR with this run log that closes #1542.

## Decisions

- Labels `feature`, `priority-medium`, `risk-medium`, `cezar`, as on the earlier phase stories; risk medium because each phase carries a migration and new contracts.
- Phases 2 and 3 are filed with "Depends on: none", as the spec says (Q-CS10), with a note that they touch the same `activities` files as phase 1, so a parallel build merges `main` before its gate.
- The spec itself is unchanged: it is already `Ready for implementation` and stays in `.ai/specs/` until its last phase lands.

## Files changed

- this run log

## Commands and results

- `curl …/api/v1/runs` — no earlier active run for 1542.
- `gh issue create` ×3 — #1581, #1582, #1583.
- `yarn verify` — all 27 steps passed.

## Open problems

None.

## Next steps

Build #1581 (and #1582, #1583 in any order) through `om-auto-fix-issue`.
