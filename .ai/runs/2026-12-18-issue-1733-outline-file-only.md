# Run: training outline attachments — phase 2, the file-only outline (#1733)

- **Trigger:** Cezar `vereino-issue` run `dd770b54`, issue #1733 labeled `cezar` (2026-12-18), skill `om-auto-fix-issue` (feature route, spec found). Duplicate guard: no other queued or running run for #1733.
- **Spec:** `.ai/specs/implemented/2026-12-17-vereino-training-outline-attachments.md`, Phase 2 (REQ-OA04, REQ-OA06; TEST-OA01 rest, OA04, OA06). The last phase: status `Implemented`, spec moved to `implemented/`.
- **Branch:** `feat/issue-1733-training-outlines-file-only`, on `main` at `aedb35bbc` (phase 1 merged as #1734).
- **Approvals:** new routes, commands, error codes and additive response fields are approved with the spec ("accepts every recommendation", #1694). No migration (phase 1 added the column), no new dependency.

## Steps

1. Claimed #1733 (assignee, `in-progress`, `🤖` claim comment naming this run, worktree and branch).
2. `lib/files.ts`: `topicFromFileName` (file name without extension, cut to 200, padded to 3 characters with the translated "Outline"), `sessionLengthMinutes` (session length within 10–240, else 60), `isFileOnly` takes any list; unit tests (100 % lines, branches, functions).
3. `data/validators.ts`: `fileOutlineCreateSchema` (today's create with an empty age category allowed), `outlineFromFileSchema` (the route's fields), the update schema accepts an empty `ageCategory`; `outlineCreateSchema` unchanged.
4. `commands/outlines.ts`: the create's body became `createOutlineIn` (shared, with `checkOnly`, a given `id` and `files`); new command `training.outlines.create_from_file` (not undoable, `replayable: false`, log holds ids only): checks first, then `attachmentService.createScoped` with `persistLink` writes the outline, a series outline's session copies (sharing the file) and the file in one transaction; a failed `persistLink` releases the stored bytes (platform scoped upload service).
5. `POST /api/training/outlines/from-file`: multipart `file` + optional `occurrenceId|activityId`, `topic`, `ageCategory`, `durationMinutes`, `language`; fills the defaults (topic from the stored file name, length from the session or the activity's next session, else 60, language from the request). The bytes check moved to `api/outline-file-upload.ts`, shared with `POST …/[id]/files`. Isolation probes for the new route.
6. Publish refusal: `training.library.publish` throws 409 `outline_needs_typed_parts` for a file-only outline after the scope check and row lock, and again before the entry is written; new error code with en/pl messages.
7. UI: `FromFileSheet` (file required with `RequiredMark`/`RequiredNote`/`ErrorSummary`, field errors, 422 at the file field, photo preview, retry keeps the file, live region); "From a file" in the session card (length prefilled from the session's start/end in the spot context) and on the new outline page ("Type the outline" / "From a file"); the file-only editor shows its files first, "Type the outline (optional)" above the parts, and needs no age category; the panel's age category is optional for a file-only outline; the publish panel says "Only typed outlines can be shared…" and offers no level (a published one can still be withdrawn).
8. Tests: TEST-OA04 (new), TEST-OA06 gains the file-only case; ran TEST-O05, TEST-OA07, ISSUE-628 and ISSUE-1693 as older tests of the touched surfaces.

## Decisions

- **One command instead of `create` + `files.add`:** DD-OA08 asks for the outline and its file in one transaction. `files.add` uploads into its own transaction and a series outline's copies are made inside the create, so running both would leave the copies without the file. `create_from_file` reuses the create's rules (`createOutlineIn`) and writes everything inside the upload's `persistLink`; `training.outlines.create` and its schema are unchanged.
- **Topic from the stored file name** (`storedFileName`: path and control characters removed), not the raw upload name.
- **Length:** an activity fact has no length, so a series outline takes its next planned session's length.
- **Age category prefill** (J-OA01 step 3 "prefilled from the group"): the group has no age category field the client can read without a new read; the field stays empty and optional, as DD-OA05 allows.
- **File-only layout follows the saved outline**, so adding the first exercise row does not move the sections; the age category becomes required as soon as the form holds an exercise.

## Files changed

- `packages/app/src/modules/training/` — `lib/files.ts` (+ test), `lib/error-codes.ts` (+ test), `data/validators.ts`, `commands/outlines.ts`, `commands/files.ts`, `commands/shared.ts`, `commands/library.ts`, `api/outline-file-upload.ts` (new), `api/outlines/from-file/route.ts` (new), `api/outlines/[id]/files/route.ts`, `components/club/FromFileSheet.tsx` (new), `OutlineEditorPage.tsx`, `PublishPanel.tsx`, `club-client.ts`, `components/backend/OutlineEditForm.tsx`, `widgets/injection/session-outline/widget.client.tsx`, `i18n/en.json`, `i18n/pl.json`.
- `packages/app/.ai/qa/tests/` — `training/TEST-OA04-outline-from-a-file.spec.ts` (new), `training/TEST-OA06-typed-outline-publish-without-files.spec.ts`, `_fixtures/outline-files.ts`, `_fixtures/isolation/inventory/training.json`.
- `.ai/specs/implemented/2026-12-17-vereino-training-outline-attachments.md` (moved, status), its changelog entry, this log.

## Commands and results

- `yarn generate` — done; `yarn typecheck`, `yarn typecheck:qa` — exit 0.
- `npx jest src/modules/training/lib` — 11 suites, 103 tests passed; `lib/files.ts` 100 % statements, branches, functions, lines.
- `yarn lint` first failed: `FromFileSheet.tsx 68:7 error react-hooks/set-state-in-effect` (the photo preview set in an effect) → the preview is a `useMemo` object URL revoked in the effect's cleanup.
- `yarn test:integration:vereino --filter TEST-OA04` — 1 passed (2.4m), first run.
- `yarn test:integration:vereino --filter TEST-OA06` — 2 passed (2.3m).
- Older tests of the touched surfaces, `yarn test:integration:vereino --filter <id>`, each `1 passed`: TEST-O05 (2.2m; new outline page and session card), TEST-OA07 (2.0m; panel), ISSUE-628-cross-club-isolation (4.6m; the new `from-file` probes). ISSUE-1693 was checked by reading it: it types a new outline after "New outline" (the default "Type the outline" mode, unchanged), so it was not rerun.
- Light gate steps before the full run (`format:check`, `glossary:check`, `qa-texts:check`, `i18n:check-hardcoded --strict`, `contracts:check`, `route-isolation:check`, `ds:check`, `spec-changelogs:check`, `spec-questions:check`, `di-commands:check`, `lessons:check`, `secrets:check`) — all exit 0.
- `yarn verify` — all 27 steps passed (`yarn test`: 338 suites, 3931 tests).
- `yarn guard` — no blocking findings.

## Open problems / next steps

- PR opened for review (`review`, `feature`, `needs-qa`, `priority-medium`, `risk-medium`: the create command's body moved into a shared function).
- None blocking. Follow-ups worth considering: an undo of a from-file create is not offered (the command is not undoable, like `files.add`); the age category is not prefilled from the group (no client read for it).
