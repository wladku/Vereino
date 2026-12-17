# Run: #1697 participation declarations — member pages, Today card, ward/profile widgets, print pages

- **Goal and trigger:** cezar child task 55e03648 of root run 982ff0b3 (issue #1697, E49-S02 phase 1), dispatched to
  build the member side of `club_documents`: `/club/documents`, `/club/documents/[id]`, the Today card, the new spot
  `vereino:club:ward:sections` with the "Documents" widget there and on `/club/profile`, and the two print pages.
- **Spec:** `.ai/specs/2026-12-16-vereino-participation-declarations.md` (*UI and Interaction Contracts*, J-PD02/03/06,
  REQ-PD03/05/08/14).
- **Branch:** `feat/issue-1697-participation-declarations-ui-55e03648`, forked from
  `feat/issue-1697-publish-confirm-see-missing-print` (the worktree started at `main`; fast-forwarded to the parent).

## Steps

1. Read the spec sections, the member routes (`api/me/**`, confirmations, print) and `services/views.ts`.
2. Copied the member frame from `duties` (`DocumentsClubFrame`, `club-profile.ts`); wrote `documents-client.ts` (feature
   check, reads with `OWN_FORBIDDEN_HEADERS` + `nullWhenForbidden`, 404 → `null`, the confirm write, plural, dates).
3. Pages: list (awaiting / confirmed / archived, `StatusTag` warning/success/closed/neutral), read and confirm (title
   focused, version line, correction, plain-text body, `FIELD_GROUP_ATTRIBUTE` checkbox group, sticky form above the
   bottom bar, `aria-live` result, 409 → refetch + notice, history), print shell + confirmation and version sheets.
4. Widgets: Today card (`club_documents.injection.club-today`), ward and own-profile "Documents"; spot added at the end
   of `people/components/club/ClubWardPage.tsx` (no testid moved; no older test asserts the ward page's last section).
5. i18n `club_documents.member.*` (with the member shell's `member.nav.*` copied from `duties`), `.today.*`, `.print.*`,
   `.kinds.*`, en + pl, sorted.
6. Browser check with a temporary Playwright spec against `yarn test:integration:vereino:start --port 5733` (deleted
   afterwards; agent-browser is not installed on this machine).

## Decisions

- **Blocking backend bug fixed** (allowed by the order): `ClubDocumentVersion` / `ClubDocumentConfirmation` get their id
  from `gen_random_uuid()` at flush, so publish stored `current_version_id = NULL` (members saw no text and could not
  confirm) and confirm answered `confirmationId: undefined`. Fix: `id: randomUUID()` in both `em.create` calls. Lesson
  `orm-created-row-has-no-id-before-flush` updated (third occurrence; suggested to the root for promotion to AGENTS.md).
- The Today card renders nothing while loading: most members have nothing to confirm, and a skeleton would flash a
  tile on Today (ISSUE-493 counts tiles).
- The profile widget hides when nothing applies to the member themself (a guardian who takes part in no group); the
  ward widget shows its empty state.
- The version print page requires `club_documents.manage`, like its route in phase 1; a member is refused by the
  platform's own "no access" page, never a toast.
- Polish "przez {name}" would need the accusative, so the confirmed line reads "Potwierdzone {date}, potwierdził(a): {name}".

## Files changed

`club_documents/components/member/**`, `components/print/**`, `frontend/club/documents/**`, `widgets/**`,
`i18n/en.json` + `pl.json`, `commands/documents.ts` + `commands/confirmations.ts` (bug fix),
`people/components/club/ClubWardPage.tsx` (spot), `.ai/lessons/orm-created-row-has-no-id-before-flush.md`.

## Commands and results

- `yarn generate` — OK; `yarn typecheck` — exit 0; eslint + prettier on the changed files — clean.
- `yarn i18n:check-hardcoded --strict`, `yarn ds:check`, `yarn glossary:check`, `yarn qa-texts:check` — exit 0
  (`ds:check` first flagged `[overflow-wrap:anywhere]`; replaced with `break-words`).
- `jest src/modules/club_documents` — 3 suites, 38 tests passed.
- Browser (375 px, pl and en, Europe/Warsaw): the first run failed — `club-document-body` empty because the API answered
  `"currentVersion":null` (the bug above). After the fix: Today card "2 dokumenty do potwierdzenia" / "2 documents to
  confirm"; list; detail with two ticked wards; confirm for one ("Potwierdzono za: Hania Kowalska."); confirmed line
  and download; confirmation print (birth year only, club zone, hash label, body; print media without chrome); ward
  widget; 409 after a v2 publish shows the notice and reloads version 2; unknown confirmation → no-access state;
  version print for the administrator with signature lines. Axe: no critical/serious violations on list, detail,
  confirmed and ward pages in pl and en. Console: only the two network lines of the deliberate 409 and 404.
  A second pass found the confirm button sticky only within the form after the text; the whole form is now the sticky
  bar, re-checked at 375 px.

## Open problems / next steps

- The panel sibling (e1859a05) shares `i18n/*.json`: expect a merge conflict in the sorted catalogs (resolve by union).
- No integration tests were written (out of this order's scope); TEST-PD02/03/08 should cover these pages.
