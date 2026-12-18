# Run: training outline files — phase 1 (#1732)

- **Trigger:** Cezar `vereino-issue` run `a11c7a57`, issue #1732 labeled `cezar` (2026-12-18). Duplicate guard: no other queued or running run for #1732.
- **Spec:** `.ai/specs/2026-12-17-vereino-training-outline-attachments.md`, Phase 1 (REQ-OA01, OA02, OA03, OA05, OA07); status set to `In progress`.
- **Branch:** `feat/issue-1732-training-outline-files-phase-1`.
- **Approvals:** the migration and the storage Ask First item are approved by the owner on #1694 (Q-OA04, 2026-12-17); new routes, commands, error codes and additive response fields are approved with the spec ("accepts every recommendation", #1694). No new dependency.

## Steps

1. Claimed #1732 (assignee, `in-progress`, `🤖` claim comment naming this run and worktree).
2. `lib/files.ts` + `lib/__tests__/files.test.ts` (limits, kinds by bytes, defensive read, count, file-only derivation, name clamp, views, size label; 100 % coverage).
3. Entity field `Outline.files` (`jsonb not null default '[]'`); `yarn mercato db generate` against an unreachable database → `Migration20261218070718_training.ts` (one `alter table … add "files"`), snapshot reviewed; never applied to a dev or real database.
4. `training.outlines.files.add|remove` (`commands/files.ts`, not undoable, `replayable: false`, log context ids only), `POST /api/training/outlines/[id]/files` (photo metadata stripped with `@vereino/core` `stripImageMetadata`), `GET|DELETE …/files/[attachmentId]`; outline read `files`, list `fileCount`; series copy (`copyIntoSessions`), `attach` and the session copy carry the files; delete releases the outline's files after the commit.
5. Release: `outlineImageReferences` replaced by `outlineFileReferences` (JSON path over `parts` and `files`), `releaseUnusedImages` → `releaseUnusedFiles`.
6. Error codes `outline_file_missing|format_unsupported|too_large`, `outline_files_limit_reached`; data export lists files (no bytes); library snapshot test proves files never reach the library; isolation inventory + seed.
7. UI: `OutlineFiles` (phone editor, read view, session card count, panel group), print page (photos after parts, PDFs by name), publish panel notice, panel Files column; en/pl.
8. Integration tests TEST-OA02, OA03, OA05, OA06 (typed case), OA07, OA08; reran ISSUE-628, ISSUE-847, TEST-O05, O06, O07.

## Decisions

- **Pre-existing bug fixed:** `parts::text like '%"attachmentId":"<id>"%'` never matched `jsonb` text (`"attachmentId": "<id>"`), so a shared exercise image was released as soon as one outline dropped it. Verified on a throwaway PostgreSQL 17 container; the new query uses `jsonb_path_query` (lax). TEST-OA03 proves a file survives while a copy lists it and is released after the last reference goes. Lesson `jsonb-text-like-and-route-headers-under-next-config`.
- **CSP:** the route's own `Content-Security-Policy` was replaced by the app CSP from `next.config.ts`; added a `source` entry for `/api/training/outlines/:id/files/:attachmentId` (`default-src 'none'; sandbox`, `nosniff`), like `/api/attachments/file/:path*`. Applies to photos as well as PDFs (stricter than DD-OA09 asks; an `<img>` load ignores it).
- **Delete releases files, not exercise images:** the spec's release rule names deleted outlines; exercise images keep today's behaviour on delete (an undo of a delete restores them). An undo of a delete shows a released file as not available.
- **Photo EXIF:** the core stripper keeps an orientation-only EXIF block; GPS and comments are dropped (TEST-OA02 asserts the GPS marker and the comment are gone).
- **RoPA:** the spec asks to extend the RoPA entry for training outlines; there is none (only A16, the library), so nothing was added — noted in the spec changelog.
- File-only outline, `from-file` route and the publish refusal are phase 2 (out of scope).

## Files changed

- `packages/app/src/modules/training/` — `lib/files.ts` (+ test), `lib/data-export.ts`, `lib/error-codes.ts` (+ tests), `data/entities.ts`, `data/queries.ts`, `data/validators.ts`, `migrations/Migration20261218070718_training.ts` + snapshot, `commands/files.ts`, `commands/outlines.ts`, `commands/shared.ts`, `commands/images.ts`, `services/images.ts`, `services/outline-view.ts`, `services/data-export-contribution.ts`, `api/outlines/[id]/files/**`, `api/outlines/[id]/route.ts`, `api/outlines/route.ts`, `api/shared.ts`, `components/club/OutlineFiles.tsx`, `OutlineEditorPage.tsx`, `OutlineReadView.tsx`, `OutlinePrintPage.tsx`, `PublishPanel.tsx`, `club-client.ts`, `components/backend/OutlineEditForm.tsx`, `OutlinesTable.tsx`, `widgets/injection/session-outline/widget.client.tsx`, `i18n/en.json`, `i18n/pl.json`.
- `packages/app/next.config.ts` — sandbox headers for the file route.
- `packages/app/.ai/qa/tests/` — `training/TEST-OA02|03|05|06|07|08-*.spec.ts`, `_fixtures/outline-files.ts`, `_fixtures/isolation/inventory/training.json`, `_fixtures/isolation/seed-training.ts`.
- `.ai/specs/…-training-outline-attachments.md` (status), its changelog file, `.ai/lessons/jsonb-text-like-and-route-headers-under-next-config.md`, this log.

## Commands and results

- `npx jest src/modules/training/lib` — 86 passed; `files.ts` 100 % lines/branches/functions.
- `yarn typecheck`, `yarn typecheck:qa`, `yarn lint` (0 errors), `yarn format:check`, `yarn ds:check`, `yarn i18n:check-hardcoded --strict`, `yarn contracts:check`, `yarn route-isolation:check` (444 routes, 909 probes, 0 problems), `yarn qa-texts:check`, `yarn di-commands:check`, `yarn spec-changelogs:check`, `yarn lessons:check` — green.
- `yarn test` — 337 suites, 3908 tests passed.
- First TEST-OA02 runs failed: (1) `content-security-policy` was the app CSP, not `sandbox` → next.config entry; (2) `Received: "ÿØÿá \"Exif  MM *…"` — the stripper keeps orientation EXIF → assertion changed to the GPS marker; one run hit `EADDRINUSE :::5561` (port held by another process on the machine), retried.
- `yarn test:integration:vereino --filter <id>` (each `1 passed`): TEST-OA02, TEST-OA03, TEST-OA05, TEST-OA06, TEST-OA07, TEST-OA08, ISSUE-628-cross-club-isolation (7.1m), and the older tests of the touched surfaces ISSUE-847, TEST-O05, TEST-O06, TEST-O07.
- `yarn verify` first failed at `glossary:check`: `"training.files.hint" names the default words for people and lacks the variant(s) …__instruction, …__classes` → whole-sentence variants added ("participants"/"uczestników"); `yarn verify --from glossary:check` passed, then one full `yarn verify`: all 27 steps passed.
- `yarn guard` — no blocking findings.

## Open problems / next steps

- PR opened for review (`review`, `feature`, `needs-qa`, `priority-medium`, `risk-medium`).

- Phase 2 (file-only outline, "From a file", publish refusal `outline_needs_typed_parts`) is a separate issue.
