# Run: issue #1694 — spec for training outline attachments

- **Trigger:** cezar `vereino-issue` run (issue labelled `cezar`, 2026-12-17).
- **Issue / branch:** #1694 / `docs/issue-1694-outline-attachments-spec`.
- **Skills:** `om-auto-fix-issue` (repo override), `om-spec-writing --autonomous`.
- **Deliverable:** design-only spec PR, as the issue's Acceptance and the owner decision comment (2026-12-17) ask: a separate small spec, not a phase of E52.

## Steps

1. Duplicate guard: no other queued or running run for #1694.
2. Claimed the issue (assignee, `in-progress`, `🤖` claim comment naming the run, worktree and branch); renamed the branch.
3. Read the owner decision on #1694 (placement, limits, library rule, storage approval), the E24 and E52 specs, and the training module code: `lib/images.ts`, `lib/outline.ts`, `data/validators.ts`, `commands/images.ts`, `services/images.ts`, the image routes, `services/library.ts`; `@vereino/core` `file-format.ts` (PDF detected by bytes) and `club_core/lib/files.ts` (PDF ≤ 10 MB precedent).
4. Wrote `.ai/specs/2026-12-17-vereino-training-outline-attachments.md` and its changelog entry.
5. Fresh-context review of the spec by a subagent (scope, consistency, code facts, isolation); findings applied (see *Review*).

## Decisions

- Storage: one additive jsonb column `training_outlines.files` (default `[]`) instead of a table — the same model as exercise images, no club-tables, export or isolation surface of a new table; within the owner's approval.
- A file-only outline keeps today's columns (topic from the file name, empty age category, prefilled length) so no existing column changes ("no change to existing data").
- Files never go to the library tenant; a typed outline is published without its files — the only default marked ⚠ for the owner (the issue's proposal had said attachments are shared; the owner's copyright reasoning and the lack of PDF metadata stripping without a dependency point the other way).
- Photos stripped of metadata at upload; PDFs served inline with CSP `sandbox`.
- PR opened as a draft because one autonomous default is flagged for confirmation (SDLC.md: drafts for autonomous defaults flagged for human confirmation).

## Review

A fresh-context subagent reviewed the spec. Applied: the `from-file` route has its own schema and the update schema accepts an empty age category (the create and update validators require `min(1)` today); the reference count behind `releaseUnusedFiles` is defined (`outlineFileReferences` over `files` and `parts`, after the commit); a probe reads a file through another outline of the same club; a malformed photo is refused; bytes are stored before the commands and released on failure; the file-only publish refusal and its test move wholly into phase 2. Checked and kept: `stripImageMetadata` lives in `@vereino/core` and `training/lib/image-metadata.ts` re-exports it.

## Commands and results

- `yarn spec-changelogs:check` → `Spec changelogs are valid`.
- `yarn spec-questions:check` → `Spec Open Questions are valid`.
- `yarn guard` → `No blocking findings.`
- `yarn verify` → `[verify] all 27 step(s) passed`, exit 0.

## Files changed

- `.ai/specs/2026-12-17-vereino-training-outline-attachments.md` (new)
- `.ai/specs/changelog/2026-12-17-vereino-training-outline-attachments/2026-12-17-initial-draft.md` (new)
- `.ai/runs/2026-12-17-issue-1694-outline-attachments-spec.md` (this log)

## Open problems / next steps

- The owner confirms or overrides Q-OA06 (files of typed outlines in the library) on the PR.
- After merge: file the phase 1 and phase 2 stories from the spec.
