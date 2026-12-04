# Run: issue #1036 — drop Google activation from the invitation link (Q-IL03)

- **Goal and trigger:** cezar run (`vereino-issue`, label event on #1036). Apply the owner's decision on Q-IL03 to the invitation link spec.
- **Spec / issue / branch:** `.ai/specs/implemented/2026-11-26-vereino-invitation-link-and-qr.md`; #1036; `docs/issue-1036-drop-invitation-google-activation`.

## Steps

1. Duplicate guard: no other queued or running run for #1036.
2. Read #1036: owner comment of 2026-12-02 answers Q-IL03 **no**, asks to drop phase 3 and IL-AC-07 and set Implemented if nothing else is open; docs-only.
3. Claimed the issue (assignee, `in-progress`, `🤖` claim comment).
4. Amended the spec: REQ-IL06 retired and moved to Non-goals with the reason, Proposed Solution item 7 and J-IL03 step 3 rewritten, TEST-IL06 row, phase 3 section, traceability row and IL-AC-07 removed (phase 3 left as a "dropped" stub so the ids stay retired), Q-IL03 resolution recorded, compliance verdict updated.
5. Ticked IL-AC-01…06 and the two generic criteria: TEST-IL01…IL05 exist under `packages/app/.ai/qa/tests/people/` and shipped in #888 (merged) and #998 (merged).
6. Status set to Implemented; `git mv` to `.ai/specs/implemented/`; fixed the one spec link (`implemented/2026-11-30-vereino-pilot-club-seed.md`). Older run logs keep the old path as history.
7. Added changelog file `2026-12-02-issue-1036-drop-phase-3-implemented.md`.

## Decisions

- Phase 3 kept as a one-line "dropped" heading instead of deleting it, so readers of older references (TEST-IL06, IL-AC-07) find why they are gone.
- No code change: password activation and connecting Google from `/club/profile` already work.

## Commands and results

- `yarn spec-changelogs:check`: valid.
- `yarn guard`: no blocking findings.
- `yarn verify`: all 25 steps passed.
- No integration test run: no code, route or test changed.

## Open problems / next steps

None. No lesson: a routine spec close-out.

## Follow-up run 2026-12-03 — merge `main` again (PR #1090, `merge-train-conflict`)

- Trigger: PR #1090 conflicted with `main` after #1045 (spec close-out VI) edited the same spec at its old path (status line, phase 3 block, acceptance criteria with `gap: #1036`).
- Worked on a detached HEAD at `origin/docs/issue-1036-drop-invitation-google-activation`; merged `origin/main` with a merge commit (no history rewrite).
- Resolution: kept this PR's `Implemented` status and the dropped phase 3; kept #1045's phase 2 exit-gate note and its per-criterion evidence; removed IL-AC-07 (dropped) and ticked the integration-coverage criterion, its phase 3 gap now dropped.
- `.ai/analysis/sec-report-since-2026-11-27.{md,html}` (#1065, merged after the move) pointed at the old spec path; updated to `implemented/`. Older run logs stay as historical records.
- `yarn spec-changelogs:check`, `yarn lessons:check`: valid. `yarn guard`: no blocking findings. `yarn verify`: all 25 steps passed. No integration test: no code, route or test changed.
