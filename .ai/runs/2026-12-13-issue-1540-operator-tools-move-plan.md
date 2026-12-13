# Run: D-063 plan for moving the operator tools to `wladku/vereino-enterprise` (#1540)

- **Trigger:** cezar task `vereino-issue` for #1540 (label `cezar`, owner decision 2026-12-13), skill `om-auto-fix-issue`.
- **Branch:** `docs/issue-1540-plan-moving-operator-tools` from `main` (`cf0744207`).
- **Route:** docs only (`direct`); no spec, code, migration or dependency.

## Steps

1. Duplicate guard: no other queued or running run for #1540. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Read D-063, the Enterprise package spec (DD-E01 to DD-E12), the usage statistics and operator CRM specs (phases), PR
   #1534 (#1529 phase 1), its spec PR #1530 (phases 2 and 3), PR #1539 (#1537) and PR #1538 (licence-key note).
3. Checked the state of every referenced issue and PR and the head SHAs of the three kept branches on `origin`
   (`8ecbce152`, `2b403f411`, `19f75b826`).
4. Inventoried `packages/app/src/modules/pilot_register/` and the public files that name it (tests, fixtures, docs,
   `modules.ts`, `vereino-modules.json`, `ISSUE-629`).
5. Read the private repository's issue list: the owner filed the move stories on 2026-12-12 (#20, #22 to #29). The plan
   maps public work onto them by number only; their texts are marked private and are not copied.
6. Wrote `.ai/specs/research/2026-12-13-d063-operator-tools-move-plan.md`.

## Decisions

- The plan lives in `.ai/specs/research/` rather than in D-063 itself: PR #1538 edits D-063, and a second edit there would
  conflict.
- Every point that needs Ask First (shipped migrations, orphaned tables, `AGENTS.md` exceptions) or conflicts with a repo
  rule ("never delete a spec") is listed as Q-MV01 to Q-MV06 for the owner, each with a recommended default.

## Files changed

- `.ai/specs/research/2026-12-13-d063-operator-tools-move-plan.md` (new)
- `.ai/runs/2026-12-13-issue-1540-operator-tools-move-plan.md` (this log)

## Commands and results

- `yarn verify`: all 27 steps passed.
- `yarn guard`: no blocking findings.

## Open problems / next steps

- The owner answers Q-MV01 to Q-MV06 on the PR.
- #1530, #1534, #1539 and #1538 merge (merge train) before step 2 of the plan.
