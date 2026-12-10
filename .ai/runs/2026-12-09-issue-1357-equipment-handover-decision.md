# Run: issue #1357 — decision record D-058 (equipment and kit handover, Enterprise)

- **Trigger:** cezar `vereino-issue` run (om-auto-fix-issue 1357), 2026-12-09.
- **Issue / epic / branch:** #1357 / #1356 (E43) / `docs/issue-1357-equipment-handover-decision`.

## Steps

1. Duplicate guard: no other queued or running run for 1357 created before this one.
2. Claimed the issue (assignee, `in-progress`, 🤖 claim comment naming the run, worktree and branch); renamed the task branch.
3. Read the issue, the epic, D-035 (Enterprise boundary), D-056 (latest decision record format) and the brief's Decisions table.
4. Wrote `.ai/specs/research/decisions/D-058-equipment-handover.md`: the decision, why, and the Enterprise boundary; no design details (the issue forbids them in the public repository).
5. Added row D58 to `.ai/specs/product-brief.md` and extended the sources line to `D-001…D-058`.
6. A read-only code survey (subagent) mapped the core reuse points for the private spec.
7. Wrote the feature spec in a fresh clone of the private Enterprise repository (outside this worktree, in the run's private temp directory) and opened a docs PR there with Open Questions and Ask First items for the owner. Nothing of its text is in this repository.
8. `yarn verify` on this branch.

## Decisions

- D57 is left to the parallel run of #1355 (D-057); this branch adds only D58, so the two brief rows may conflict textually on merge (adjacent lines). The later PR resolves it by keeping both rows.
- The sources line says `D-001…D-058` although D-057 is on another branch; it is correct once both merge.
- The Enterprise skeleton (#853) is not merged; the private spec sits under `.ai/specs/` of the private repository as the issue allows.

## Files changed

- `.ai/specs/research/decisions/D-058-equipment-handover.md` (new)
- `.ai/specs/product-brief.md` (row D58, sources line)
- `.ai/runs/2026-12-09-issue-1357-equipment-handover-decision.md` (this log)

## Commands and results

- `yarn verify`: all 27 steps passed (build 163 s); `yarn format:check` 0 unformatted; `yarn guard`: no blocking findings.
- No integration test: the change is documentation only.

## Open problems / next steps

- The owner answers the private spec's Open Questions and Ask First items.
- Generic core hooks the spec needs (optional modules contributing to a person's data export and departure) become separate public issues after the owner's yes.
