# Run: the organiser's public notes on a one-off event (P-06, #1576)

- **Date:** 2026-12-15
- **Agent / tool:** Claude Code (claude-opus-5-5), cezar run `b25e8d69` (`vereino-issue`), `om-auto-fix-issue` (feature route, no new spec: one optional field, as the issue says)
- **Trigger:** issue #1576 labelled `cezar` by the owner
- **Spec / issue / branch:** club management spec (REQ-027) and navigation spec P-06 (REQ-N13); #1576; owner decision item 7 on #1541 (2026-12-13, migration approved); branch `feat/issue-1576-organiser-public-notes-one-off`
- **Status:** done (PR opened)

## Goal

Let the organiser publish practical notes (who may enter, the start, sign-up, entry fee) on a one-off event, shown on
the public Events page P-06, in a new public field separate from the internal `Activity.description`.

## Steps

1. Duplicate guard: no other queued or running run of #1576. Read the issue (author `wladku`, owner) and the decision
   comment on #1541 (`OWNER`, item 7: the additive migration is approved). Claimed the issue (assignee, `in-progress`,
   claim comment naming the run).
2. Pure rule `activities/lib/public-notes.ts` (normalize: `\r\n` → `\n`, trim, empty → null; 2000-character limit; only
   a one-off activity) with 100 % unit coverage.
3. Entity `Activity.publicNotes` (`public_notes text null`); `yarn db:generate` produced
   `Migration20261215045053_activities.ts` (one `add column` / `drop column`), snapshot diff shows only the column.
4. Writes: `eventCreateSchema`, `activityCreateSchema`/`activityUpdateSchema` accept `publicNotes`; the commands
   normalize it and answer 422 `public_notes_too_long` / `public_notes_requires_one_off` with `field: "publicNotes"`
   (new error codes, en/pl messages). Snapshots (audit/undo) carry the field; a club event's part writes null.
5. Reads: the panel list and detail of an activity return `publicNotes`; the `activities.publicEvents` contribution
   returns `notes` for a one-off event (null for a club event); `GET /api/club_core/public/{clubSlug}/events` documents
   `notes`; the P-06 card renders them as plain text with `whitespace-pre-line`.
6. Forms: the coach's phone form `/club/events/new` and the panel form (B-14, shown only for a one-off activity) get an
   optional "Notes for the public page" textarea with a help text; the internal description keeps its label.
7. Integration test `ISSUE-1576-public-event-notes` (coach creates a match with notes in the browser; P-06 JSON and page
   in pl/en at 375 px, light/dark, axe; description never public; 422 refusals; panel edit; undo).
8. Spec changelog files for both specs.

## Decisions

- Limit 2000 characters after trimming and the label "Notes for the public page (optional)" /
  "Informacje na stronę publiczną (opcjonalnie)" — the implementation defaults the issue allowed.
- The request schema caps the raw text at 20 000 characters (400 above); the 2000-character limit is the command's
  422, because the issue asks for 422 at 2001 characters and a Zod error answers 400.
- The panel create route also accepts `publicNotes` (same rule), because the panel form creates one-off activities too.
- An update that turns a one-off activity with notes into a series answers 422 unless the notes are cleared; the panel
  form sends `publicNotes: null` for a series, so it clears them itself.
- `club_core export-club`/`delete-club` need no change: the table is already listed and the export reads whole rows
  (`to_jsonb(row)`), so the new column is included. No new route, so no isolation probes.
- No DB check constraint on the length (the issue asked for none; the commands own the rule).

## Files changed

- `packages/app/src/modules/activities/lib/public-notes.ts` (new) and its test; `lib/public-events.ts`,
  `lib/member-event.ts`, `lib/error-codes.ts` and their tests
- `activities/data/entities.ts`, `data/validators.ts`, `migrations/Migration20261215045053_activities.ts` (new),
  `migrations/.snapshot-open-mercato.json`
- `activities/commands/one-off-event.ts`, `events.ts`, `activities.ts`, `club-event-parts.ts`
- `activities/api/shared.ts`, `api/activities/route.ts`, `api/activities/[id]/route.ts`, `api/events/route.ts`
- `activities/services/public-events.ts`; `activities/components/ActivityForm.tsx`, `activity-form-values.ts`,
  `client-helpers.ts`, `club/ClubEventPage.tsx`; `activities/i18n/en.json`, `pl.json`
- `club_core/services/public-blocks.ts`, `api/public/[clubSlug]/events/route.ts`, `components/public/public-client.ts`,
  `components/public/PublicEventsView.tsx`
- `packages/app/.ai/qa/tests/activities/ISSUE-1576-public-event-notes.spec.ts` (new), `_fixtures/activities.ts`
- `.ai/specs/changelog/2026-10-20-vereino-club-management/2026-12-15-issue-1576-public-event-notes.md`,
  `.ai/specs/changelog/2026-11-14-vereino-parity-navigation-and-naming/2026-12-15-issue-1576-public-event-notes.md`

## Commands and results

- `yarn db:generate`: activities generated one migration, every other module "no changes".
- `yarn typecheck`, `yarn typecheck:qa`, `yarn lint` (warnings only, pre-existing), `yarn format:check`,
  `contracts:check`, `route-isolation:check`, `qa-texts:check`, `di-commands:check`, `i18n:check-hardcoded`,
  `spec-changelogs:check`: pass.
- `npx jest src/modules/activities/lib`: 51 suites, 620 tests pass; changed lib files at 100 % lines/branches/functions.
- `yarn test:integration:vereino --filter ISSUE-1576`: 1 passed (2.2 m).
- `TEST-N14` (P-06) and `ISSUE-140` (coach form): see the PR body.
- `yarn verify`: see the PR body.

## Open problems / next steps

- None known. The migration must be applied by the owner's normal deploy; it is additive.
