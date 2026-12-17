# Training outlines: attach a PDF or a photo of an existing outline

**Date**: 2026-12-17
**Status**: Ready for implementation — spec story #1694 (follows E24, #671; kept apart from E52, #1690, by the owner's decision on #1694, 2026-12-17). The owner's answers on #1694 settle placement, file types and limits, the shared library rule and the storage Ask First item (Q-OA01…Q-OA04); the owner confirmed Q-OA06 on PR #1712 (2026-12-17). The autonomous defaults Q-OA05 and Q-OA07…Q-OA09 are listed under *Open Questions*; none blocks a phase. Phases 1–2 may be built.

> Use `om-spec-writing` for every new application, multi-module feature, or other non-trivial business slice. Keep every section below; write `N/A — {reason}` when a section does not apply. Change the status to `Ready for implementation` only after every blocking open question is resolved and the traceability table covers every requirement.

Sources: issue #1694 and the owner decision comment on it (2026-12-17); the training outlines spec [`2026-11-23-vereino-training-outlines-and-medical-expiry.md`](2026-11-23-vereino-training-outlines-and-medical-expiry.md) (E24; outlines, images REQ-O06, print REQ-O09, series copies, the D-038 library DD-O07…DD-O15); the exercise library spec [`2026-12-17-vereino-exercise-library-for-outlines.md`](2026-12-17-vereino-exercise-library-for-outlines.md) (E52, D-069; touches the same `parts` json, not the files). Code facts checked at `b6b3dd2dc` (`main`, 2026-12-17): `training/lib/images.ts`, `lib/outline.ts`, `lib/data-export.ts`, `data/entities.ts` (`training_outlines`), `data/validators.ts`, `commands/images.ts`, `commands/outlines.ts`, `services/images.ts`, `services/library.ts`, `api/outlines/[id]/images/**`, `components/club/OutlineEditorPage.tsx`, `OutlinePrintPage.tsx`, `components/backend/OutlineEditForm.tsx`, `@vereino/core` `file-format.ts` (PDF already detected from its bytes), `image-metadata.ts`, and the section materials of `club_core/lib/files.ts` (PDF up to 10 MB, the reference for an uploaded PDF).

## TLDR

A coach attaches **up to 5 files** to a training outline: a **PDF** (up to 10 MB) or a **photo** of a paper outline (JPEG, PNG or WebP, up to 5 MB). The files open on the phone and show on the outline's print page after the typed parts. An outline may hold **only files**: "New outline → From a file" takes a photo or a PDF and links an existing paper outline to a session in about a minute; topic and age category are optional then, the length is prefilled.

Files stay in the club. A file-only outline cannot be published to the shared library (D-038, owner decision 3); a typed outline is published without its files (Q-OA06, confirmed by the owner).

Storage: one additive column `files` (jsonb, default `[]`) on `training_outlines`; the bytes live in the platform `attachments` module like today's exercise images. Two phases: (1) files on any outline, (2) the file-only outline.

## Problem Statement

- Many coaches already have outlines on paper or as PDFs, often with drawn diagrams (courses, the federation's programme, their own templates). In a club demo they asked to upload such an outline instead of retyping it (#1694).
- Today an outline is typed field by field and holds only one image per exercise (JPEG, PNG or WebP, 5 MB, at most 12 per outline; `training/lib/images.ts`). There is no PDF and no file for the whole outline.
- Before a federation certification inspection coaches still carry the paper version, so Vereino holds an incomplete record of the club's training.

## Overview and Success Measures

- **Primary outcome:** in the first month after release in a pilot club, at least a quarter of the sessions that have an outline got it through "From a file" or carry at least one file.
- **Leading indicators:** files attached per active coach; file-only outlines later completed with typed parts (a sign the file was a bridge, not a replacement).
- **Baseline:** zero (no outline file exists). Counted from `training_outlines.files`; no tracking table.
- **Market / product reference:** coaching and school tools (for example TeamSnap and Spond file attachments on events, Google Classroom attachments, the DFB and PZPN course materials handed out as PDFs). **Adopted:** attach a file to the plan from the phone camera or the file picker; open it in the browser's own viewer; a file list with name, kind and size. **Rejected:** OCR or AI conversion of a scan into typed parts (unreliable on handwriting and diagrams, and a provider dependency — a later spec may add it), an in-app PDF viewer or annotation, cloud-drive links.

## Goals

- **REQ-OA01** — A coach who may edit an outline attaches a PDF (≤ 10 MB) or a photo (JPEG, PNG or WebP, ≤ 5 MB) to it, at most 5 files per outline, from the phone editor and the panel; removes a file; the format is read from the bytes, never from the name.
- **REQ-OA02** — Whoever may read the outline opens each file on the phone (PDF in the browser's viewer, photo full screen) and sees the files on the session's outline card.
- **REQ-OA03** — The print page shows the photos after the typed parts and lists the PDFs by name, so the printed outline says what is attached.
- **REQ-OA04** — A coach creates a file-only outline ("From a file"), for a session, a recurring activity or as an own outline; topic and age category may be empty and the length is prefilled.
- **REQ-OA05** — Files follow the outline: a series outline's session copies show its files, a copy from an own outline into a session carries them, the 72-hour lock refuses changes, deleting the last outline that references a file releases it.
- **REQ-OA06** — A file-only outline is refused by the library publish (409); a typed outline is published without its files and the publish panel says so; the library copy into a club carries no files.
- **REQ-OA07** — Files respect the club's roles and many-clubs isolation (D-034), the person data export, the club export and deletion, and a photo's location and camera metadata never stay in the stored file.

## Non-goals

- Converting a scan or PDF into typed parts (OCR, AI drafting).
- Files in the shared library (owner decision 3 for file-only outlines; Q-OA06 for typed ones) and files on library entries.
- Previews of PDF pages (thumbnails), page counts, or a PDF viewer of our own; the browser's viewer opens the file.
- Removing metadata from PDFs (it needs a PDF library, a new dependency; the files never leave the club, see *Security*).
- Files on an exercise (the existing exercise image stays as it is) or on a library exercise (E52).
- More formats (Word, HEIC, video). A phone camera in the browser hands over JPEG; an iPhone file picker converts HEIC to JPEG on upload.

## Proposed Solution

### Design Decisions and Alternatives

| Decision | Rationale | Alternative considered | Why rejected / deferred |
|---|---|---|---|
| **DD-OA01** The outline's files are a jsonb list `files` on `training_outlines` (not null, default `'[]'`): `[{ attachmentId, ownerOutlineId, kind: 'pdf' \| 'photo', fileName, size, addedAt }]`, at most 5. Additive column, existing rows read `[]` (owner decision 4) | the same model as the exercise images, which live in `parts` json with `{ attachmentId, ownerOutlineId }`; the list is read and written with its outline in one row and one optimistic lock; a series copy shares files by reference | a table `training_outline_files` | a second table needs its own club-tables entry, export, delete and isolation rows for a list of at most 5 that is never queried on its own |
| **DD-OA02** Bytes in the platform `attachments` module, private partition `privateAttachments`, owner entity `training:outline` and the uploading outline as the only assignment; served only through the outline's route | identical to `OUTLINE_IMAGE_*` (lesson `attachment-owner-assignment-and-release`); a file is released by the owner after the commit that dropped the last reference: `releaseUnusedFiles` asks a new `outlineFileReferences` (`data/queries.ts`, beside `outlineImageReferences`) how many live outlines of the scope list the attachment id in `files` or in an exercise image of `parts`, and releases only at zero | a new partition | no reason to split storage policy from the exercise images |
| **DD-OA03** Limits in a framework-free `training/lib/files.ts`: PDF ≤ 10 MB (`club_core` `MATERIAL_MAX_BYTES` precedent), photo ≤ 5 MB (`OUTLINE_IMAGE_MAX_BYTES`), 5 per outline, counted apart from the 12 exercise images; formats by magic bytes through `@vereino/core` `checkFileBytes` | owner decision 2; byte checks already exist for PDF | one shared limit for images and files | a scanned PDF is larger than an exercise photo; the counts answer different needs |
| **DD-OA04** A photo is re-encoded without metadata at upload (`@vereino/core` `stripImageMetadata`, re-exported by `training/lib/image-metadata.ts`), so location, camera and owner fields never reach storage; a photo the stripper reads as malformed is refused with 422 `outline_file_format_unsupported` | a phone photo carries GPS of the coach's home or the pitch; the D-038 publish already strips, the club copy should too | strip only on publish | files are never published (DD-OA06); a club-internal file is still read by every coach of the group |
| **DD-OA05** A file-only outline keeps today's columns: the `from-file` route has its own input schema and fills the defaults before it runs `training.outlines.create`, so today's create schema is unchanged. An empty topic is stored as the first file's name without its extension (cut to 200, padded to the 3-character minimum with the translated word "Outline"), an empty age category as `''` (the column has no check), and the length stays required, prefilled with the session's length or the activity's default, else 60 minutes. The update schema accepts an empty `ageCategory` (today `.min(1)`), so a file-only outline can be edited without inventing a category; a typed outline's editor still asks for one | no existing column changes (owner decision 4: additive only, no change to existing data); every reader of `topic` and `duration_minutes` keeps working; the PZPN file name (`outlineFileName`) still has a topic | make `topic`, `age_category`, `duration_minutes` nullable | changes existing columns and every reader (list sort, print header, PZPN export, library) for a value the coach can fill in one tap |
| **DD-OA06** "File-only" is derived, not stored: an outline whose three parts hold no exercise and whose `files` is not empty. The library publish refuses it with 409 `outline_needs_typed_parts`; a typed outline's snapshot (`librarySnapshot`) leaves `files` out, so no file is ever copied into the library tenant | owner decision 3; no flag to keep in sync; the snapshot is an allow-list, so leaving files out needs no code beyond a test | a `kind` column | a stored flag goes stale the moment a coach types the first exercise |
| **DD-OA07** Files are added and removed by their own routes and commands (`training.outlines.files.add|remove`), not inside `outlines.update`; an update keeps the stored `files` and ignores any `files` a client sends, as `keepKnownImages` does for images | the upload is multipart and the bytes are checked before the command; the server owns the list, so a forged `attachmentId` from another outline or club cannot be attached | files in the update payload | the JSON update cannot carry bytes, and trusting client refs leaks files across outlines |
| **DD-OA08** "From a file" is one route, `POST /api/training/outlines/from-file` (multipart: `file`, and the target `occurrenceId` \| `activityId` \| none, optional `topic`, `ageCategory`, `durationMinutes`), which checks and stores the bytes first, then runs `training.outlines.create` and `training.outlines.files.add` in one database transaction; when the commands fail, the route releases the stored attachment (the same compensation as the image upload) | linking a paper outline is one step on the phone: take a photo → done; a half-created outline without its file never exists | create, then upload in two requests | a failed upload leaves an empty outline titled "Outline" on the session |
| **DD-OA09** A PDF is served `inline` with `Content-Security-Policy: sandbox`, `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`; a photo as the exercise image route serves today | the browser's PDF viewer opens it on the phone; the sandbox stops any script or form inside a PDF from running with the app's origin | `attachment` (download) | on a phone a download hides the file in a folder; the inspection use case wants it open on screen |

## Domain Vocabulary and Business Rules

| Term / invariant | Precise meaning or rule | Source of truth | Failure behavior |
|---|---|---|---|
| Outline file | a PDF or a photo attached to the whole outline, not to an exercise | `training_outlines.files` | — |
| Photo | JPEG, PNG or WebP by its bytes, ≤ 5 MB, stored re-encoded without metadata | `lib/files.ts` | 422 `outline_file_format_unsupported`, `outline_file_too_large` |
| PDF | `%PDF-` by its bytes, ≤ 10 MB, stored as uploaded | `lib/files.ts` | as above |
| BR-OA1 | at most 5 files per outline | `files.add` command | 422 `outline_files_limit_reached` |
| BR-OA2 | adding or removing a file changes the outline's version (optimistic lock) and is refused on a locked outline | `files.add|remove` | 409 `optimistic_lock_conflict`, `outline_locked` |
| File-only outline | no exercise in any part and at least one file (derived) | `lib/files.ts` `isFileOnly` | — |
| BR-OA3 | a file-only outline is never published; a published typed outline never carries files into the library | publish command, `librarySnapshot` | 409 `outline_needs_typed_parts` |
| BR-OA4 | a file is released when no live outline of the club references it in `files` or in `parts` (a series and its session copies share the file); release runs after the commit | `releaseUnusedFiles`, `outlineFileReferences` | a failed release keeps the file and logs; the next release retries |
| BR-OA5 | an outline whose parts become empty after its last file was removed is still valid (an empty typed outline is valid today) | validators | — |

## Users, Permissions, and Scope

| Actor | Attach / remove | Open files | Create from a file | Publish |
|---|---|---|---|---|
| Club administrator | any outline of the club (`training.manage`) | any | any session or activity | typed outlines only, files not included |
| Coordinator | outlines of own sections | as read today | own sections' sessions | as today |
| Coach / assistant | outlines they may edit (`training.outlines.write` + the existing record rules) | outlines they may read | own groups' sessions and own outlines | as today |
| Member, guardian | — | — (outlines are not shown to members today) | — | — |
| Another club, anyone without a session | — | — (404) | — | — |

No new ACL feature: `training.outlines.write` and the existing record rules of `commands/outlines.ts` (`authorizeScoped`) gate every action. Scope comes from the session's tenant and organization; a file is read only through an outline found in that scope.

## Reuse and Ownership Map

| Capability | Reuse / extend / app-own | Module | Integration seam | Why |
|---|---|---|---|---|
| Byte checks, file names | reuse | `@vereino/core` `file-format.ts` | `checkFileBytes`, `storedFileName` | PDF already detected |
| Photo metadata removal | reuse | `@vereino/core` `image-metadata.ts` | `stripImageMetadata` | used by the library publish |
| Storage, release | reuse / extend | platform `attachments`; `training/services/images.ts` | `createScoped`, `readScoped`, `releaseScoped`; `releaseUnusedImages` → shared reference count over images and files | one release rule |
| File list rules | app-own (new) | `training/lib/files.ts` | pure | 100 % unit coverage |
| Outline commands, lock, series copies | extend | `training/commands/outlines.ts`, `commands/images.ts` | `copyIntoSessions`, `assertNotLocked`, `attach` | files follow the outline |
| Print page, editors, session card | extend | `OutlinePrintPage.tsx`, `OutlineEditorPage.tsx`, `OutlineReadView.tsx`, `OutlineEditForm.tsx`, the session widget | — | same module |
| Library publish | extend (refusal only) | `training/services/library.ts`, `commands/library.ts` | `librarySnapshot` allow-list | owner decision 3 |
| Data export, club export and delete | extend | `training/lib/data-export.ts`, club contributors | `people.dataExport`, `club_core.clubExport/clubDelete.training` | existing contracts; no new table, so `lib/club-tables.ts` is unchanged |

## Architecture and Data Flow

```text
phone/panel editor ── "Attach a file" ──► POST /api/training/outlines/[id]/files (multipart)
                         checkOutlineFile(bytes) → photo: stripImageMetadata → attachments.createScoped (training:outline)
                         ──► command training.outlines.files.add ──► training_outlines.files += ref (version +1)
session / outline view ── tap file ──► GET /api/training/outlines/[id]/files/[attachmentId] (inline; PDF sandboxed)
editor ── remove ──► DELETE …/files/[attachmentId] ──► training.outlines.files.remove ──► post-commit releaseUnusedFiles
"New outline → From a file" ──► POST /api/training/outlines/from-file ──► create + files.add (one transaction)
series outline ── copyIntoSessions ──► session copies share files by { attachmentId, ownerOutlineId }
publish ──► file-only? 409 : librarySnapshot (files left out)
```

- **Module boundaries:** everything stays in `training`; `activities` is read through the existing directory service for the session's length (DD-OA05).
- **Extension points:** none in other modules.
- **Compatibility:** one new column with a default; existing routes keep their contracts (`GET /api/training/outlines/[id]` gains an additive `files` array); new routes only. The library snapshot is unchanged.

## User Journeys

### Journey J-OA01 — Link a paper outline to a session (file-only)

1. A coach opens a session on `/club` (Today) → "Outline" → "New outline" and picks **"From a file"**.
2. The phone offers the camera or a file; the coach takes a photo of the paper outline.
3. A short sheet shows the photo's thumbnail, topic (empty, placeholder "from the file name"), age category (prefilled from the group), length (prefilled with the session's length), "Save".
4. The outline is created on the session with the photo; the session card shows "Outline: <topic> · 📎 1".
5. Failure: a HEIC or Word file → "Only PDF, JPEG, PNG or WebP"; too large → "PDF up to 10 MB, photos up to 5 MB"; offline → the sheet keeps the picked file and offers retry.

### Journey J-OA02 — Attach a PDF to a typed outline

1. On `/club/training/outlines/[id]` the coach opens the **Files** section above the parts and taps "Attach a file", picks a PDF from the phone.
2. The list shows "Warm-up diagrams.pdf · PDF · 2.4 MB" with "Open" and "Remove".
3. Failure: a sixth file → the button is disabled with "At most 5 files"; the outline was changed elsewhere → 409, "changed by someone else — reload"; a session ended more than 72 hours ago → the section is read-only.

### Journey J-OA03 — Show it at an inspection

1. The coach opens the session's outline on the phone and taps the PDF; it opens in the browser's viewer. A photo opens full screen with pinch zoom.
2. Or the coach prints the outline: typed parts, then each photo on its own page, then "Attached PDF files: …".

### Journey J-OA04 — Try to share a file-only outline

The "Share in the library" panel shows "Only typed outlines can be shared. Files stay in your club." and no level picker; for a typed outline with files it shows "The files are not shared."

## UI and Interaction Contracts

Closest references: the phone editor `components/club/OutlineEditorPage.tsx` (exercise image upload), `OutlineReadView.tsx`, `OutlinePrintPage.tsx`, `PublishPanel.tsx`, the panel `components/backend/OutlineEditForm.tsx` (`CrudForm`) and `OutlinesTable.tsx` (`DataTable`), the section materials upload of `club_core` (PDF list), and `.ai/guides/backend-ui.md`. Member pages are Tailwind on Open Mercato tokens at 375 px; the panel uses `CrudForm`/`DataTable`. Every surface: loading, empty, error, conflict (409), permission denied, keyboard, a11y, `en` and `pl`, light and dark; required fields with `RequiredMark`, `RequiredNote`, `ErrorSummary` in the custom sheet.

| Surface / route | Purpose and primary actions | Data source / mutations | Closest installed reference | Canonical shell / components | Required states | Requirement IDs |
|---|---|---|---|---|---|---|
| Files section in `/club/training/outlines/[id]` | list, attach (camera or file), open, remove | `GET /api/training/outlines/[id]`, `POST/DELETE …/files` | exercise image upload in `OutlineEditorPage.tsx` | list rows, file input `accept="application/pdf,image/jpeg,image/png,image/webp"` | uploading (progress), empty ("No files — attach a PDF or a photo of a paper outline"), 422 per file, 409, locked read-only, limit reached | REQ-OA01, OA05 |
| "From a file" in the new outline flow (`/club/training/outlines/new` and the session's "New outline") | pick file, confirm topic, category, length | `POST /api/training/outlines/from-file` | `outlines/new` page | sheet with required length | uploading, 422, offline retry | REQ-OA04 |
| `OutlineReadView` and the session outline card | open files; paperclip count | outline read | `OutlineReadView.tsx` | photo full screen in a `Dialog`, PDF in a new tab | missing file (released) → row "File not available" | REQ-OA02 |
| `/club/training/outlines/[id]/print` | photos after the parts, PDFs by name | outline read + file routes | `OutlinePrintPage.tsx` | print CSS: each photo `break-before: page`, fit to the sheet | a file-only outline prints the header table and the files | REQ-OA03 |
| `/backend/training/outlines/[id]` | files panel below the form: attach, open, remove | same routes | `OutlineEditForm.tsx` | a panel beside `CrudForm` (its own upload, the outline's lock token) | as the phone | REQ-OA01 |
| `/backend/training/outlines` | a "Files" count column | list route (`files` count) | `OutlinesTable.tsx` | `DataTable` column | — | REQ-OA01 |
| `PublishPanel.tsx` | notice per BR-OA3 | — | itself | `Alert` (info) | file-only → no level picker | REQ-OA06 |

### Files section (phone)

```text
┌───────────────────────────────────────┐
│ Files (2 of 5)                         │
│ 📄 Warm-up diagrams.pdf  PDF · 2.4 MB  │
│                       [Open] [Remove]  │
│ 🖼 IMG_0412.jpg       Photo · 1.1 MB   │
│                       [Open] [Remove]  │
│ [ + Attach a PDF or a photo ]          │
│ PDF up to 10 MB, photos up to 5 MB     │
└───────────────────────────────────────┘
```

- **Behavior:** one file per pick; the upload sends the outline's lock token and updates the editor's version; "Remove" asks for confirmation; a file-only outline shows the Files section first and the empty parts below with "Type the outline (optional)".
- **Keyboard / a11y:** the file input has a visible label; upload progress and results are announced in a live region; "Open" on a PDF says "opens in a new tab"; photos carry the file name as alternative text.
- **Localization:** `training.files.*` in `en.json` and `pl.json`; error codes mapped to messages.

## Data Models

### `training_outlines` (changed, additive)

| Field | Type / nullability | Scope / index | Sensitive | Lifecycle and validation |
|---|---|---|---|---|
| `files` | jsonb not null default `'[]'` | none (read with the row) | file names may name a person — club-internal, as outline text | ≤ 5 refs `{ attachmentId: uuid, ownerOutlineId: uuid, kind: 'pdf'\|'photo', fileName: string ≤ 200, size: int, addedAt: ISO }`; written only by `files.add|remove`, the create-from-file route and the series copy; read defensively (`readFiles`: an invalid list reads as `[]`, never as an error) |

Migration (owner decision 4, approved on #1694): `alter table "training_outlines" add column "files" jsonb not null default '[]';` — generated with `yarn db:generate`, reviewed, never applied to validate. No other table changes; the attachments are rows of the platform `attachments` module as for exercise images.

## API, Command, and Error Contracts

| Method / command | Path / ID | Auth and feature gate | Input | Success / event | Errors | Requirement IDs |
|---|---|---|---|---|---|---|
| `POST` → `training.outlines.files.add` | `/api/training/outlines/[id]/files` | `training.outlines.write` + edit rule; lock token header | multipart `file` | 201 `{ file, updatedAt }` | 404; 409 `optimistic_lock_conflict`, `outline_locked`; 422 `outline_file_missing`, `outline_file_format_unsupported`, `outline_file_too_large`, `outline_files_limit_reached` | OA01 |
| `GET` | `/api/training/outlines/[id]/files/[attachmentId]` | `training.outlines.write` + read rule | — | bytes, inline (DD-OA09) | 404 unknown outline or a file it does not reference | OA02 |
| `DELETE` → `training.outlines.files.remove` | same | as add | lock token header | 200 `{ updatedAt }`; post-commit release | 404; 409 | OA01, OA05 |
| `POST` → `training.outlines.create` + `files.add` | `/api/training/outlines/from-file` | `training.outlines.write` + the create rules of today | multipart `file`, `occurrenceId` \| `activityId` \| none, optional `topic`, `ageCategory`, `durationMinutes`, `language` | 201 with the outline | as create (409 `outline_exists`, 404 target) and as add | OA04 |
| `GET` | `/api/training/outlines/[id]` (changed, additive) | as today | — | adds `files: [{ attachmentId, kind, fileName, size, url }]` | — | OA02 |
| `GET` | `/api/training/outlines` (changed, additive) | as today | — | each item adds `fileCount` | — | OA01 |
| `POST` | `/api/training/outlines/[id]/publish` (changed) | as today | — | snapshot without files | 409 `outline_needs_typed_parts` (new code) | OA06 |

Every new route declares per-method `metadata` and `openApi`, gets cross-club probes in `.ai/qa/tests/_fixtures/isolation/inventory/training.json` (a club B outline or attachment id answers 404), and new error codes go to `training/lib/error-codes.ts` with messages in both catalogs. Like `images.add|remove`, the file commands are not undoable (the bytes are not in the audit log) and store only ids in their log; the file name is not written to `__redoInput` (`replayable: false`, lesson `command-input-with-secrets-is-not-replayable`). `BACKWARD_COMPATIBILITY.md`: every change is additive (new routes, a new optional response field, a new error code on publish); no tier-protected surface changes.

## Events, Jobs, Notifications, and Cross-Module Flows

| Trigger | Producer | Consumer | Side effect | Retry / idempotency / audit |
|---|---|---|---|---|
| `files.add|remove` | `training` commands | none | outline version raised | command audit (ids only) |
| file removed, outline deleted, session copy deleted | `training` | post-commit `releaseUnusedFiles` | releases files no live outline of the club references | a failed release keeps the file; the next release of that file retries |
| `activities.occurrence.generated` | `activities` | `training.outlines.sync_sessions` (existing) | a new session's copy of a series outline shares its files | existing idempotency |
| club deletion / export | `club_core` | training contributors (extended) | files exported as attachment ids and names; deleted with the club's attachments | many-clubs BR-M4 |

No new event id, club job key or notification (`SWEEP_SCHEDULES`/`CLUB_JOBS` unchanged).

## Security, Privacy, and Compliance

- **Authorization:** existing feature `training.outlines.write` plus the record rules of today's outline routes; no role names.
- **Tenant isolation:** a file is reachable only through an outline found in the caller's scope and only when that outline's `files` lists it (as `outlineImages` gates images); the server owns the list (DD-OA07), so an attachment id of another outline or club cannot be attached or read. Isolation probes for the three new routes; `ISSUE-628-cross-club-isolation` proves a club B id answers 404.
- **File content:** formats by magic bytes; photos re-encoded without metadata (DD-OA04); PDFs served sandboxed with `nosniff` (DD-OA09), never on a public route. A malicious PDF reaches only coaches of the same club who may read the outline.
- **Personal data:** a scan may show children's names (attendance lists drawn on a paper outline). It stays in the club like the outline text; the upload hint says "Do not upload lists of players". Files are not encrypted at the application level (same as exercise images and section materials).
- **Data export (#527):** the `training` contributor lists the files of the outlines the person authored (name, kind, size, attachment id; no bytes), as for images.
- **Departure, club leaving:** files stay with the club's outlines; the club deletion removes them with the club's attachments.
- **Compliance pack:** `docs/compliance/ropa.md` entry for training outlines gains "attached files"; no new recipient.
- **Library:** no file ever reaches the library tenant (BR-OA3), so no copyright, licence or lawyer item is added; Q-OA06 records the owner's decision.

## Integration Coverage

| Test ID | Level | Setup / fixture | Actions | Assertions | Requirement IDs |
|---|---|---|---|---|---|
| TEST-OA01 | unit | — | `lib/files.ts`: limits, kind from format, `isFileOnly`, `readFiles` defensive read (invalid list → `[]`), topic from file name, keep stored files on update, malformed photo refused | 100 % lines, branches, functions | OA01, OA04, OA06 |
| TEST-OA02 | integration (375 px, en/pl) | club, coach, typed outline | attach a PDF and a JPEG with EXIF GPS; open both; remove one; try a sixth file, a 11 MB PDF, an HTML file renamed `.pdf`; stale lock token; read a file through another outline of the same club | list and version; 404 for the other outline's id; stored JPEG has no EXIF; PDF headers `inline`, CSP `sandbox`, `nosniff`; 422 codes; 409 | OA01, OA02, OA07 |
| TEST-OA03 | integration | recurring activity with a series outline; a session ended > 72 h ago | attach a file to the series outline; generate sessions; delete a copy; remove the file from the series; try on the locked session | copies list the file and serve it; locked 409; the file is released only after the last reference (in `files` or `parts`) goes | OA05 |
| TEST-OA04 | integration (375 px) | session without outline | "From a file" with a photo, empty topic | outline on the session, topic from the file name, length = session length, card shows 📎 1; a second create 409 `outline_exists` | OA04 |
| TEST-OA05 | integration | outline with 2 photos and a PDF | open the print page | photos after the parts, PDF names listed; a file-only outline prints header + files | OA03 |
| TEST-OA06 | integration | library configured; a file-only and a typed outline with files | publish both; copy the typed entry into club B | 409 `outline_needs_typed_parts`; entry snapshot has no files; club B's copy has `files = []` | OA06 |
| TEST-OA07 | integration (panel) | administrator | attach and remove in `/backend/training/outlines/[id]`; list column | same results; count column | OA01 |
| TEST-OA08 | integration / security | `ISSUE-628-cross-club-isolation` with the new inventory; data export | run; export the coach's data | every new route 404 for club B ids; export lists the files without bytes | OA07 |

## Implementation Phases

Stories are filed from this spec after it merges (E24 follow-ups, #1694's children).

### Phase 1 — Files on an outline

- **Depends on:** none; owner decisions 1–4 on #1694 (migration approved).
- **Outcome:** a coach attaches PDFs and photos to any outline, opens them on the phone and prints them.
- **Deliverables:** migration and entity field `files`; `lib/files.ts` + tests; `files.add|remove` commands and the two routes; `releaseUnusedFiles` (images and files counted together); series copy and attach carry files; outline read and list fields; Files section on the phone, read view and session card; print page; panel files panel and list column; publish snapshot leaves files out and the publish panel notice for typed outlines (no file-only outline can exist yet, so the refusal waits for phase 2); data export; isolation inventory; i18n; error codes.
- **Steps (each leaves the app working):** (1) core lib and unit tests; (2) migration, entity, read fields; (3) commands, routes, release, inventory; (4) phone editor, read view, session card; (5) print page; (6) panel; (7) export and publish notice.
- **Requirements closed:** REQ-OA01, OA02, OA03, OA05, OA07. **Tests:** TEST-OA01 (part), OA02, OA03, OA05, OA07, OA08; TEST-OA06's typed-outline case (snapshot and library copy without files).
- **Validation:** `yarn db:generate` (review), `yarn generate`, `yarn verify`, `yarn test:integration:vereino --filter <id>` per test.
- **Exit gate:** on a 375 px phone a coach attaches a photo and a PDF and opens both; light, dark, en, pl.

### Phase 2 — The file-only outline

- **Depends on:** phase 1.
- **Outcome:** a paper outline is linked to a session in about a minute.
- **Deliverables:** `POST /api/training/outlines/from-file`; relaxed create rules for a file-only outline (DD-OA05); "From a file" in the new-outline flow and from the session; file-only layout of the editor; publish refusal `outline_needs_typed_parts` (checked in the publish command after the lock and scope checks) and its panel notice; the update schema's empty age category.
- **Requirements closed:** REQ-OA04, REQ-OA06. **Tests:** TEST-OA01 (rest), OA04, OA06.
- **Exit gate:** from Today, a coach takes a photo and the session shows the outline with the file in at most 4 taps.

### Ask First items

| Item | Phase | Kind | Approval |
|---|---|---|---|
| `training_outlines.files` jsonb default `'[]'` | 1 | migration (additive) | approved — owner decision 4 on #1694, 2026-12-17 |
| New routes, commands, error codes; additive response fields | 1, 2 | contracts (additive) | approved with the spec (owner: "accepts every recommendation", #1694) |
| New dependencies | — | none proposed (PDF handling needs none) | — |

## Requirement Traceability

| Requirement | Journey / surface | Data/API/event contracts | Phase | Tests | Acceptance criterion |
|---|---|---|---|---|---|
| REQ-OA01 | J-OA02, Files section, panel | `files`, `POST/DELETE …/files` | 1 | TEST-OA01, OA02, OA07 | AC-OA01 |
| REQ-OA02 | J-OA03, read view, session card | `GET …/files/[attachmentId]` | 1 | TEST-OA02 | AC-OA02 |
| REQ-OA03 | J-OA03, print page | outline read | 1 | TEST-OA05 | AC-OA03 |
| REQ-OA04 | J-OA01, "From a file" | `POST /api/training/outlines/from-file` | 2 | TEST-OA01, OA04 | AC-OA04 |
| REQ-OA05 | — | series copy, lock, release | 1 | TEST-OA03 | AC-OA05 |
| REQ-OA06 | J-OA04, publish panel | snapshot without files (phase 1), publish refusal (phase 2) | 2 | TEST-OA06 | AC-OA06 |
| REQ-OA07 | — | isolation inventory, export, metadata strip | 1 | TEST-OA02, OA08 | AC-OA07 |

## Rollout, Migration, and Rollback

- One additive migration; existing outlines read `files = []`. No feature flag: the Files section is a new part of pages coaches already use.
- Rollback: an older build ignores the `files` column (MikroORM maps only declared properties) and the files stay stored; re-deploying the newer build shows them again. Dropping the column is never part of a rollback.

## Risks and Tradeoffs

| Risk / tradeoff | Impact | Mitigation / detection | Residual risk |
|---|---|---|---|
| A file-only outline replaces typed outlines for good | the library and the E52 exercise library get fewer typed outlines | the file-only editor invites typing ("Type the outline (optional)"); success measure tracks file-only outlines later typed | accepted; the owner chose the minute-long path |
| A scan shows children's names | personal data in club storage | upload hint; files never leave the club; club deletion removes them | accepted, as outline text |
| A malicious PDF | script in the viewer | magic bytes, CSP `sandbox`, `nosniff`, club-only audience | low |
| Storage growth | 5 × 10 MB per outline | limits; files released with their last outline | low; measured in the pilot |
| Topic from a camera file name ("IMG_0412") | a poor list title | the sheet shows the topic field first with the file name as placeholder; editable later | minor |
| Stripping re-encodes a photo | slightly lower quality | same encoder as the library publish | minor |

## Acceptance Criteria

- [ ] **AC-OA01** — A coach attaches up to 5 files (PDF ≤ 10 MB, photo ≤ 5 MB, by bytes) and removes them on the phone and in the panel; wrong formats and sizes refuse with their codes.
- [ ] **AC-OA02** — Every file opens on a 375 px phone (PDF inline and sandboxed, photo full screen); the session card shows the file count.
- [ ] **AC-OA03** — The print page shows photos after the typed parts and lists PDFs by name, also for a file-only outline.
- [ ] **AC-OA04** — "From a file" creates a session's outline with one photo or PDF, topic optional, length prefilled.
- [ ] **AC-OA05** — Session copies of a series outline show its files; the 72-hour lock refuses changes; a file is released only when no outline references it.
- [ ] **AC-OA06** — A file-only outline is refused by publish with `outline_needs_typed_parts`; no library entry or library copy carries files.
- [ ] **AC-OA07** — Every new route passes the cross-club isolation test; stored photos have no EXIF; the data export lists files without bytes.
- [ ] Every listed surface matches its recorded reference, with complete loading, empty, error, conflict, keyboard, a11y, responsive, light and dark states.
- [ ] Every affected API and UI path has self-contained integration coverage and `yarn verify` passes.

## Final Compliance Report

| Check | Status | Evidence / resolution |
|---|---|---|
| Applicable `AGENTS.md` files and routed guides/skills reviewed | pass | `AGENTS.md`, `.ai/guides/spec-delivery.md`, `om-spec-writing`, the E24 and E52 specs |
| Data models, APIs, events, UI, and tests are internally consistent | pass | traceability table |
| Every workflow completes end to end without a catch-all integration phase | pass | phases 1–2 each close requirements |
| Platform-native reuse and extension points were chosen before custom code | pass | attachments, `checkFileBytes`, `stripImageMetadata`, image release rule |
| UI contracts identify references, canonical components, and theme/state coverage | pass | UI table |
| Every phase has dependencies, bounded slices, tests, value, and an observable exit gate | pass | phases |
| Blocking open questions resolved and Ask First items approved | pass | Q-OA01…Q-OA04 answered by the owner on #1694; Q-OA06 confirmed by the owner on PR #1712; Q-OA05, Q-OA07…Q-OA09 are non-blocking defaults |

Verdict: `Ready for implementation; no owner question remains open.`

## Open Questions

Q-OA01…Q-OA04 are the owner's answers on #1694 (2026-12-17); the owner confirmed the default of Q-OA06 on PR #1712 (2026-12-17). Q-OA05 and Q-OA07…Q-OA09 are autonomous defaults of this spec run, applied in the design above.

| ID | Question | Owner | Blocking? | Resolution / decision date |
|---|---|---|---|---|
| Q-OA01 | A separate spec, or a phase of the E52 spec? | Władek Kuć | no | resolved 2026-12-17 (#1694): a separate, small design-only spec |
| Q-OA02 | File types, sizes and count? | Władek Kuć | no | resolved 2026-12-17 (#1694): PDF ≤ 10 MB; JPEG, PNG, WebP ≤ 5 MB; at most 5 files per outline |
| Q-OA03 | May a file-only outline enter the shared library? | Władek Kuć | no | resolved 2026-12-17 (#1694): no; only typed outlines go into the library (D-038) |
| Q-OA04 | **Ask First:** storage change and migration? | Władek Kuć | no | resolved 2026-12-17 (#1694): approved — an additive table or column with an additive migration and no change to existing data; this spec uses one column (DD-OA01) |
| Q-OA05 | A file-only outline: make topic, age category and length nullable, or keep the columns and fill defaults? | Władek Kuć | no | default: keep the columns (DD-OA05) — topic from the file name, empty category, length prefilled; stays within the "no change to existing data" approval |
| Q-OA06 | A **typed** outline published to the library: share its files too (issue proposal), or leave them in the club? | Władek Kuć | no | resolved 2026-12-17 (PR #1712): the owner confirmed the default — leave them in the club (DD-OA06). Reasons: the copyright concern behind decision 3 applies to scans attached to typed outlines too, PDF metadata cannot be removed without a new dependency, and the typed outline already carries what others can search and copy. Sharing photos only (re-encoded) would need a new owner decision and its own phase |
| Q-OA07 | Remove metadata from photos at upload? | Władek Kuć | no | default: yes (DD-OA04), with the existing `stripImageMetadata` |
| Q-OA08 | How does a PDF open on the phone? | Władek Kuć | no | default: inline in the browser's viewer, sandboxed (DD-OA09); no in-app viewer |
| Q-OA09 | Does the print page embed photos and PDFs? | Władek Kuć | no | default: photos embedded after the parts, one per page; PDFs listed by name (a browser cannot print a PDF inside a page) |

## Changelog

Each change is its own file in `.ai/specs/changelog/2026-12-17-vereino-training-outline-attachments/` (`YYYY-MM-DD-<slug>.md`, one `| date | change |` row), so parallel PRs never conflict here. Never add rows to this section.
