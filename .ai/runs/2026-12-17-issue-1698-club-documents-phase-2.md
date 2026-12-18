# Run: #1698 — E49-S03, participation declarations phase 2 (D-066)

- **Trigger:** Cezar run `eaba6dd9-22c2-473c-a84d-a3101416458e` (workflow `vereino-issue`, `om-auto-fix-issue`), issue labelled `cezar` on 2026-12-17.
- **Issue:** https://github.com/wladku/Vereino/issues/1698 — epic #1650, decision D-066.
- **Spec:** `.ai/specs/implemented/2026-12-16-vereino-participation-declarations.md` → Phase 2.
- **Branch:** `feat/issue-1698-staff-phone-reminders-paper`.

## Goal

Phase 2: staff on the phone (group link, status page), "Remind", paper confirmations, copy for the next term, "All clubs", the coordinator's and treasurer's print of a blank version on the phone.

## Steps

1. Duplicate guard: no other queued or running run for #1698. Phase 1 (#1697) merged as PR #1704 the same day. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Backend slice (commit `0ddb73efa`), see *Decisions*.
3. UI in two child tasks with disjoint scopes (briefs below): `55431c7a` phone UI (branch `feat/issue-1698-club-documents-phone-ui`), `e25d477f` panel UI (branch `feat/issue-1698-club-documents-panel-ui`). Both branches had been created at `main` by the orchestrator and were reset to the parent tip by the children before any work. Each diff reviewed and merged with `--no-ff`; the i18n catalogs merged without conflict (disjoint prefixes), both stay sorted with 376 keys.
4. Integration tests written by the root: TEST-PD05 (API and the phone page of the coach and the coordinator), TEST-PD07 (API) and TEST-PD07 panel (made from child B's throwaway spec), TEST-PD11, TEST-PD12; TEST-PD06 extended to the phase 2 grants.
5. Child A's finding fixed by the root: the version print's back link led a coordinator or treasurer from the phone into the panel; it now goes back to `/club/documents` unless the page was opened from `/backend`.

## Decisions

- **Two new read routes** beyond the spec's table (recorded in the API table and the changelog file): `GET /groups/{id}/status` (the phone page needs one group's documents in one read, with the reminder availability and the paper picker) and `GET /staff/documents` (the coordinator's and treasurer's print list; an empty list for plain members, never a 403, so the member page may always ask).
- **Paper is its own command** `club_documents.confirmations.record_paper` on the same route (the body's `channel: 'paper'` selects it): its grants (club administrator, or the coordinator of a section of the subject's group, with `remind` or `manage`) differ from the member's confirm. A subject outside the document's scope or the caller's reach is skipped as `not_in_scope`, so the answer tells nothing about another section. Any published version of the document may be recorded (the version on the paper); the date may be neither after today nor before that version's publish date (club dates). The date is stored at noon UTC.
- **Reach from grants, never role names** (`lib/staff.ts`): club administrator everything; coordinator the groups of their sections (status, remind, paper, confirmation print, version print of their sections' and their groups' documents, never a club-wide one); coach the groups they coach, read-only; treasurer prints every version and reads no status.
- **"Remind"** shares the 3-day key window with the reminder at publish (`services/reminders.ts` refactored into `enqueueReminders` + `publishReminders`); 429 `club_documents_reminder_too_soon` with `nextAllowedOn` only when there were confirmers and all were inside the window; no missing people answers 202 with 0. A coordinator reminding a club-wide document must name a group (the reach is the group's section).
- **Copy** takes no lock token (it does not change the source); the copy holds the current version's text (a never-published source: its draft), the same kind and scope, and the given dates; undoable while it is an unpublished draft.
- **"All clubs"** counts only (`documents_unconfirmed`, path `/club/documents`); no title, id or child leaves the club.
- TEST-PD05's "3 days later" moves the reminder keys' dates back in `foundation_dispatches` (`ageReminders`): the server clock cannot move.

## Files changed

- `club_documents`: `acl.ts`, `di.ts`, `lib/staff.ts` (new), `lib/reminders.ts`, `lib/documents.ts`, `lib/error-codes.ts`, `data/validators.ts`, `commands/{documents,confirmations,reminders}.ts`, `services/{staff,all-clubs-contribution}.ts` (new), `services/{reminders,status,views}.ts`, routes `api/status`, `api/versions/[id]/print`, `api/documents/[id]/{confirmations,reminders,copy}`, `api/groups/[id]/status`, `api/staff/documents`, `api/shared.ts`; phone UI (`components/member/*`, `frontend/club/documents/status`, the version print meta, widget `club-group-documents`); panel UI (`components/panel/*`, `backend/club/documents/[id]/page.tsx`); `components/print/VersionPrintPage.tsx`; i18n en and pl.
- `account_links`: `lib/all-clubs.ts` (+ test), `components/club/account-links-client.ts`, i18n.
- `@vereino/core` `roles.ts`: coordinator `club_documents.status` + `.remind`, coach `club_documents.status`.
- Tests: `_fixtures/club-documents.ts`, isolation inventory, TEST-PD05, PD06, PD07, PD07 panel, PD11, PD12.
- Spec API table and changelog file `2026-12-17-issue-1698-phase-2.md`.

## Commands and results

- `yarn jest src/modules/club_documents --coverage` (lib): 49 passed, 100 % lines, branches, functions (first run 83 % branches in `lib/reminders.ts`: an optional chain and an untested order; rewritten and a test added). `@vereino/core` `yarn test`: 247 passed.
- `yarn typecheck`, `npx tsc -p .ai/qa/tests/tsconfig.json`, eslint on the module: clean. `yarn route-isolation:check`: 437 routes, 890 probes, 0 problems.
- `yarn test:integration:vereino --filter …`, each run locally: TEST-PD07 (API) passed; TEST-PD12, PD11, PD05 (API) passed; TEST-PD06 failed at the treasurer's print page (`club-version-print-sheet` not found — the page still required `club_documents.manage` before child A's change), passed after the merge; TEST-PD05 with the phone part, ISSUE-483: passed; TEST-PD07 (API + panel), TEST-PD01 (API + panel): passed.
- `yarn verify`: failed at `i18n:check-hardcoded` (`PaperConfirmationSheet.tsx`: `throw new Error('no version')`), fixed with an `[internal]` message; `yarn verify --from i18n:check-hardcoded`: every step passed, build included.
- `yarn guard`: no blocking findings.

## Open problems

- Production enablement still waits for the lawyer's answers L1, L3, L4 (Q-PD01, Q-PD02, Q-PD11).
- Polish for later (child A): at 375 px the paper sheet's footer covers the last radio until scrolled.

## Next steps

- Phase 3 (E49-S04): documents in the sign-up form.

## Child briefs

Common to both children:

- Read `AGENTS.md` (binding) and the spec's phase 2 (*UI and Interaction Contracts*, *API* table, J-PD04, J-PD07, REQ-PD06, PD07, PD09, PD14).
- The phase 2 backend is committed on the base branch (`0ddb73efa`); read it, do not change it:
  - `api/groups/[id]/status` (GET): one group's published documents, each with `counts`, `rows`; with `canRemind` also `reminder { recipients, available, nextAllowedOn }`, each open row's `confirmers` (paper picker) and `confirmationId`;
  - `api/staff/documents` (GET): documents the caller may print (administrator and treasurer: all; coordinator: their sections); an empty list for anyone else;
  - `api/documents/[id]/reminders` (POST `{ groupId?, personIds? }` → 202 `{ recipients, nextAllowedAt }`; 429 `club_documents_reminder_too_soon` with `nextAllowedOn`);
  - `api/documents/[id]/confirmations` (POST `{ channel: 'paper', versionId, subjectPersonIds (1–10), confirmedOn, byPersonId?, note? (≤ 200) }` → 201 `{ items, skipped }`; 422 `club_documents_invalid` with `field` `confirmedOn` or `byPersonId`);
  - `api/documents/[id]/copy` (POST `{ title?, validFrom?, validUntil? }` → 201 `{ id }`);
  - `api/status` (GET): now feature `club_documents.status`, narrowed to the caller's reach.
- Features: `club_documents.status` (coach, coordinator), `.remind` (coordinator), `.manage` (administrator holds `club_documents.*`).
- Follow the phase 1 UI code in the module. UI strings only in `i18n/en.json` and `i18n/pl.json` (flat keys, alphabetically sorted: insert, never reorder). A read that may answer 403 goes through `nullWhenForbidden` (`@vereino/ui`). Never the `brand` variant of `Tag`/`StatusBadge`. Custom forms: `RequiredMark`, `RequiredNote`, `ErrorSummary`, `fieldProblemProps`, `focusFirstProblem` (`@vereino/ui`); a `CrudForm` keeps its own. Phone first (375 px). Polish generic texts say "prowadzący" (`yarn glossary:check`).
- Checks: `yarn generate`, `yarn typecheck`, `cd packages/app && npx eslint src/modules/club_documents`, `npx prettier --write` on your files, and a browser check with a throwaway Playwright spec (never committed) through `yarn test:integration:vereino --filter <throwaway id>` (never a fixed `--port`), 375 px, pl and en, console without errors, axe without serious violations. Fixtures: `packages/app/.ai/qa/tests/_fixtures/club-documents.ts` (`documentsClubFor`), `_fixtures/groups.ts` (`signedInStaff`, `addMembership` with role `coach`).
- No `/tmp`: temp files with `mktemp` under `$HOME/tmp`. Commit on your branch with `git commit -s` (scope `club_documents`); never edit `.ai/specs`, `.ai/runs` or anything outside your scope; never push. Report with `cez task report` (files, commands and results).

### Child A — phone UI

Scope: `club_documents/components/member/**`, `club_documents/frontend/**`, `club_documents/widgets/**` (with `widgets/injection-table.ts`); i18n keys only under `club_documents.staff.*` and `club_documents.groupLink.*`.

1. Link widget `club_documents.injection.club-group-documents` on the spot `vereino:club:group:actions` (page `/club/groups/[id]`; reference `activities/widgets/injection/club-group-absences` on the same spot): "Dokumenty" / "Documents" → `/club/documents/status?groupId=<id>`. It runs `POST /api/auth/feature-check` for `club_documents.status` before any read and renders nothing when refused (`ISSUE-483` fails on any 403/404 on the group page for a guardian).
2. Page `/club/documents/status` (`frontend/club/documents/status/page.tsx` + `page.meta.ts`, `requireFeatures: ['club_documents.status']`), reading `GET /api/club_documents/groups/{groupId}/status` through `nullWhenForbidden`:
   - per document: title, version, "N/M potwierdzonych" (confirmed / in scope), the missing names, the no-confirmer ones marked "brak osoby, która może potwierdzić", the confirmed rows with date and who; "Wszyscy potwierdzili" when nobody is missing; a no-documents state; loading, error and not-found (404) states;
   - with `canRemind`: **Przypomnij** per document (disabled with "Można ponownie przypomnieć od {date}" when `reminder.available` is false and `nextAllowedOn` is set; after success the count and the next date; a 429 shows the same next-date text); **Zapisz papierową** per open row, opening a bottom sheet (focus trapped) with the date on the paper (required, default today, not after today), the confirmer picker from `row.confirmers` plus "nobody named", an optional note (≤ 200), posting `channel: 'paper'` with `versionId` = the document's `currentVersion.id`; **Pobierz potwierdzenie** → `/club/documents/confirmations/{confirmationId}/print` for confirmed rows with an id;
   - a coach (`canRemind` false) sees the same list read-only, without buttons.
3. Print on the phone (REQ-PD14): on `/club/documents` a staff section "Dokumenty do druku" from `GET /api/club_documents/staff/documents` (nothing rendered for an empty list), each row with **Drukuj** → `/club/documents/versions/{currentVersion.id}/print`; `frontend/club/documents/versions/[id]/print/page.meta.ts` → `requireFeatures: ['club_documents.confirm']` (the route decides by grants and answers 404; the page shows its not-found state). Check that the confirmation print page works for a coordinator.

### Child B — panel UI

Scope: `club_documents/components/panel/**`, `club_documents/backend/**`; i18n keys only under `club_documents.panel.*`.

In the editor `/backend/club/documents/[id]`:

1. **Kopiuj na kolejny okres** (J-PD07) on a published or archived document: a dialog with title (prefilled), `validFrom`, `validUntil` → `POST …/copy`, then navigate to the new draft; 422 at the field.
2. **Przypomnij** on a published document that asks: confirm dialog → `POST …/reminders` (no body: the whole club); success toast with the count and the next date; 429 shows "Można ponownie przypomnieć od {date}".
3. **Zapisz papierową** in the status table: on a missing or no-confirmer row a dialog (date on the paper, required, default today, not after today; the version, default the current one, from the document's versions; the confirmer the paper names, from the row's guardians, or "nobody named"; note ≤ 200) → `POST …/confirmations` with `channel: 'paper'`. The panel status table reads `GET /api/club_documents/status` (rows without confirmers): take the picker from `GET /api/club_documents/groups/{groupId}/status` for the row's first group (`rows[].confirmers`), or add no picker and record "nobody named" when that read fails — pick the simpler sound option and say which in the report.
4. Confirmed rows link **Pobierz potwierdzenie** where phase 1 does not already.
