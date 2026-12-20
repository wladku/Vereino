# Run: close-out of the training outlines and medical expiry spec (#1769)

- **Goal / trigger:** cezar run `vereino-issue` for #1769 (E55-S09, epic #1758, gap analysis P5): close out `.ai/specs/2026-11-23-vereino-training-outlines-and-medical-expiry.md` — tick criteria with evidence, set the status or name the outside item that keeps it open. Docs only.
- **Branch:** `docs/issue-1769-training-outlines-spec-close-out`
- **Spec:** `.ai/specs/2026-11-23-vereino-training-outlines-and-medical-expiry.md`

## Steps

1. Duplicate guard: one other run for 1769 (created later, cancelled); this run is the earliest. Claimed #1769 (assignee, `in-progress`, claim comment).
2. Read the spec: AC-O01…AC-O13 and the coverage criterion were already ticked with evidence (close-outs V #842 and VI #1030). The Ask First table still showed four items as *open*.
3. Checked the code on `main` (7bf8f5308): `activities.occurrenceFacts` and the spot `vereino:club:occurrence:sections` (used by `training` and `lifts` widgets), `VEREINO_LIBRARY_*` in `training/services/library.ts` and `library-init.ts`, the `trainingLibrary` rule in `AGENTS.md`, and probe kind `library` in `packages/app/scripts/check-route-isolation.mjs`.
4. Found the owner approvals: #683 comment 7153988630 (phase 2 items) and #685 comment 7154123767 (the three phase 4 items), both 2026-11-25.
5. Updated the Ask First table, the compliance report (DD-O10a row now a pass), the verdict with a close-out note, the V-O1/V-O2 rows and the status line; added the changelog file `2026-12-20-issue-1769-close-out.md`.

## Decisions

- **Status stays `In progress`.** V-O1 and V-O2 are the spec's own exit-gate checks of phases 3 and 2 and wait for a certified club (an outside item on #671; the gap analysis lists them under *Outside reviewers*). No owner record closes them, so the spec does not move to `implemented/`. The status line names them, as the issue asks.
- The lawyer items Q-O03 and Q-O06 gate the production release, not the spec; they are already in `docs/compliance/legal-verification.md`. Not changed.
- No decision changed; no other spec touched.

## Files changed

- `.ai/specs/2026-11-23-vereino-training-outlines-and-medical-expiry.md`
- `.ai/specs/changelog/2026-11-23-vereino-training-outlines-and-medical-expiry/2026-12-20-issue-1769-close-out.md`
- this run log

## Commands and results

- `yarn spec-changelogs:check` — valid.
- `yarn guard` — "No blocking findings" (compared with `7bf8f5308`).
- `yarn verify` — `[verify] all 28 step(s) passed`, exit 0 (build 119 s).
- Process note: the first gate was started with a shell `&` and looked dead from a second shell, so a second `yarn verify --from build` was started in the same worktree and failed with "Another next build process is already running". The first run was alive and finished green. Start long gates with the tool's background mode, not `&` (lesson `parallel-integration-runs-need-own-worktree` already covers one gate per worktree).
- No integration test: docs only, no test id added or changed.

## Open problems / next steps

- When the owner records V-O1 and V-O2 on #671, set `Status: Implemented` and `git mv` the spec to `.ai/specs/implemented/`.
