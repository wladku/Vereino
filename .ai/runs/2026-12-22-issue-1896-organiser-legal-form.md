# Run: issue #1896 — optional legal form of the organiser in the club settings

- **Trigger:** cezar `vereino-issue` run (`om-auto-fix-issue`), issue labelled `cezar` on 2026-12-22.
- **Issue:** #1896 (epic #1840), opened by the owner; the additive migration is approved on the issue.
- **Branch:** `feat/issue-1896-organiser-legal-form-settings`.
- **Spec gate:** `direct` — one generic, owner-approved setting with its acceptance criteria on the issue; no spec.

## Goal

An optional `organiserLegalForm` on the club settings (`association`, `foundation`, `company`, `sole_trader`,
`public_body`, `other`, or null = not given, the default): validated by the settings library, edited by the club
administrator on `/backend/club/settings` (en, pl), readable through the existing settings read, carried by the club
export and restore, and read by nothing else in the core.

## Steps

1. Duplicate guard (`/api/v1/runs`): no other run of #1896. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Followed the pattern of `pzpnCertificationLevel` / `clubVocabulary` (nullable enum settings):
   `lib/settings.ts` (`ORGANISER_LEGAL_FORMS`, `isOrganiserLegalForm`, field schema, default null), the entity column,
   `services/settings.ts` (`storedSettingsOf`), `commands/settings.ts` (write and undo), the route's response schema
   and OpenAPI text, the settings form select (group "Club", after the short name) and the en/pl catalogs.
3. `yarn db:generate` offline (`DATABASE_URL` on a closed port): one `club_core` migration
   (`Migration20261222190858_club_core`, `add "organiser_legal_form" text null`), rewritten in the house style
   (`lock_timeout`, `drop column if exists`); snapshot updated; every other module "no changes". Not applied.
4. Export and restore copy whole rows (`services/club-offboarding.ts`), so the column travels without code; the
   deletion's tombstone scrub leaves it (it is not personal data, like the PZPN level and the vocabulary).
5. Tests: unit test in `lib/__tests__/settings.test.ts`; new `ISSUE-1896-organiser-legal-form` (API null default,
   set, 400 unknown, page select shows, saves and clears); `TEST-M07` sets the form before the export and checks the
   archived settings row and the restored row.
6. `BACKWARD_COMPATIBILITY.md` additive entry; module README.

## Decisions

- An unknown value is rejected by the update schema (the patch schema's enum) with 400, as the issue asks for
  validation by the settings library; no new business error code.
- No check constraint: the library validates, like `pzpn_certification_level` and `club_vocabulary`.
- The value is not scrubbed from the deletion tombstone (not personal data).

## Commands and results

- `npx jest src/modules/club_core/lib/__tests__/settings.test.ts` — 22 passed.
- `yarn typecheck` — exit 0.
- `yarn test:integration:vereino --filter ISSUE-1896` — first run failed:
  `expect(locator).toHaveCount(expected) failed … Expected: 7 Received: 8` (the platform `CrudForm` adds an empty
  placeholder option to a select that is not `required`). Fixed by marking the select `required` with "Not given" as
  its own choice (as the PZPN level select does); rerun: 1 passed.
  Screenshots added (en/pl, 1280 and 375 px): the first attempt failed with `toContainText` on an `{ exact: true }`
  pattern (AGENTS.md says never); fixed with the unanchored pattern; the field help no longer says "Optional" since
  the select carries the required mark. Final run after a lint fix: 1 passed.
- `yarn test:integration:vereino --filter TEST-M07` — 2 passed (the club_core export/restore test and the
  communication test of the same id).
- `yarn verify` — first run failed at `format:check` (3 files of this change unformatted); `yarn format`, then
  `yarn verify --from format:check`: all 21 steps passed; then a full `yarn verify`: all 28 steps passed. After the screenshot changes
  `yarn verify --from typecheck:qa` failed at `lint` (`restrict-template-expressions`, a number in a template literal of
  the new test); fixed with `String(width)`; `yarn verify --from lint`: all 23 steps passed.
- `yarn guard` — no blocking findings.

## Open problems / next steps

- None known; the first consumer is outside this repository (epic #1840).

## PR

- Branch pushed, PR opened against `main` (labels `review`, `feature`, `needs-qa`, `screenshots`, `priority-medium`,
  `risk-medium`).
