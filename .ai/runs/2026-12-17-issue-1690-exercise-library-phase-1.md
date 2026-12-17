# Run: issue #1690 — exercise library for training outlines, phase 1 (E52-S02)

- **Trigger:** cezar `vereino-issue` run `6b322003-9e87-4959-ac2a-a118c35a5a5e` (epic #1690 labelled `cezar`, 2026-12-17).
- **Issue:** #1690 (epic E52, decision D-069; owner-authored).
- **Spec:** `.ai/specs/2026-12-17-vereino-exercise-library-for-outlines.md` (status → In progress; changelog file
  `2026-12-17-issue-1690-phase-1.md`).
- **Approvals:** the `## Default applied` comment on #1690 (owner account, 2026-12-17): Q-EX01…Q-EX07, Q-EX09, Q-EX14,
  Q-EX16 as recommended; Ask First Q-EX10…Q-EX13 (the migrations, the contracts, the `AGENTS.md` wording) approved as
  specified. Q-EX08 and Q-EX15 stay open; they concern phases 3–5 only.
- **Branch:** `feat/issue-1690-exercise-library-training-outlines`.
- **Scope of this run:** phase 1 only (own and club exercises, loading them; phone and panel). Phases 2–5 stay open
  on the epic.

## Steps

1. Duplicate guard: no other queued/running run for #1690. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. `@vereino/core` `exercise-tags.ts`: the part, topic and equipment lists per discipline (football, swimming, other),
   `checkExerciseTags` (catalogue order, no duplicates, players both empty or 1–200 with from ≤ to); 100 % coverage.
3. `training/lib/outline.ts`: optional server-owned `origin` on an outline exercise (`.optional().catch(undefined)`,
   so an unknown kind never empties the parts) and `keepKnownOrigins` (a stored origin kept as often as it is stored,
   wherever it moved; a client cannot add one). Wired into `training.outlines.create|update`. The library schema
   carries the origin too; `publishedOrigin` drops `ref` of `own`/`club` at publish; `clubPartsOf` keeps it.
4. `training_exercises` entity, migration (`yarn db:generate`, new table only, hand-written `down()`), club table list.
5. `lib/exercises.ts` (schemas, read/edit rules, list scope condition, load copy), `commands/exercises.ts`
   (`training.exercises.create|update|delete|images.set|images.remove`, `training.outlines.load_exercise`),
   `services/exercise-view.ts`, routes `/api/training/exercises`, `/[id]`, `/[id]/image`,
   `/api/training/outlines/[id]/exercises`; error codes `exercise_not_found`, `exercise_not_editable`,
   `exercise_tag_unknown`, `part_full`; data export section `training_exercises`; departure `hasHistory` counts
   exercises; isolation probes and a seeded club exercise in `seed-training.ts`.
6. UI: `ExerciseFields`, `ExerciseLibrarySheet` (tab "Mine and club"), `SaveExerciseDialog`, `useExerciseLibrary`
   in the phone editor and the panel editor; `/club/training/exercises` (+ `[id]`), `/backend/training/exercises`;
   en/pl catalogs with section vocabulary variants.
7. Integration tests TEST-EX02 (phone), TEST-EX03 (API, with TEST-EX10's club part), TEST-EX04 (panel), TEST-EX11
   (swimming). TEST-EX09 is the existing `ISSUE-628-cross-club-isolation` with the new inventory entries.

## Decisions

- The load's lock token is the body field `outlineUpdatedAt` (as the spec's API table names it), read through
  `authorizeScoped`'s `expectedUpdatedAt`; the other writes use the platform header like the outline routes.
- The load checks its source exercise first, in the trusted club, so a club B exercise id answers 404 whatever the
  outline's version (the isolation probe's rule: same answer as an id that exists nowhere).
- An own exercise of another coach answers 404 on read and write (it is not theirs to know of); a club exercise the
  caller may read but not change answers 403 `exercise_not_editable`.
- No `training.exercise.*` events: the spec lists no consumer in phase 1, and an event id is a contract; they can be
  added with the first consumer.
- The load's undo restores the outline's parts but leaves the copied image file: the platform's `releaseScoped`
  refuses to run inside a transaction without deferred clean-up, and an undo runs in one. The file stays, owned by the
  outline and referenced by nothing (an orphan, like the outline edit's own undo leaves today); follow-up below.
- Club-added age categories: accepted as any 1–60 character value on save (template values are ordered first); the
  club's dictionary is not read again on save. Publishing (phase 3) drops values outside the template (DD-EX08).

## Files changed

- `packages/core/src/exercise-tags.ts`, `index.ts`, `__tests__/exercise-tags.test.mjs`
- `packages/app/src/modules/training/` — `lib/{outline,library,exercises,data-export,error-codes,club-tables}.ts` and
  tests, `data/entities.ts`, `migrations/Migration20261217120839_training.ts` + snapshot, `commands/{outlines,exercises}.ts`,
  `services/{exercise-view,directory,data-export-contribution,departure-contribution}.ts`, `api/exercises/**`,
  `api/outlines/[id]/exercises/route.ts`, `components/{ExerciseFields,ExerciseLibrarySheet,SaveExerciseDialog}.tsx`,
  `components/{exercise-client.ts,use-exercise-library.tsx}`, `components/club/{ExercisesPage,OutlineEditorPage,OutlinesListPage}.tsx`,
  `components/backend/{ExercisesTable,OutlineEditForm}.tsx`, `frontend/club/training/exercises/**`,
  `backend/training/exercises/**`, `i18n/{en,pl}.json`
- `packages/app/.ai/qa/tests/_fixtures/isolation/{inventory/training.json,seed-training.ts}`,
  `packages/app/.ai/qa/tests/training/TEST-EX0{2,3,4}-*.spec.ts`, `TEST-EX11-*.spec.ts`
- `.ai/specs/2026-12-17-vereino-exercise-library-for-outlines.md`, its changelog file

## Commands and results

- `yarn workspace @vereino/core test`: pass, 100 % (incl. `exercise-tags.ts`).
- `jest src/modules/training/lib` with coverage: 74 tests pass, 100 % lines/branches/functions.
- `yarn typecheck`, `typecheck:qa`, `lint` (training), `ds:check`, `i18n:check-hardcoded --strict`, `contracts:check`,
  `route-isolation:check` (422 routes, 880 probes, 0 problems), `glossary:check` (after adding the vocabulary
  variants: 0 problems), `di-commands:check`, `qa-texts:check`, `spec-changelogs:check`, `spec-questions:check`: pass.
- Integration and `yarn verify`: see *Results*.

## Results

- `yarn test:integration:vereino --filter …` (one id per run):
  - TEST-EX03: run 1 `1 passed (2.2m)`.
  - ISSUE-628 (cross-club isolation, the new inventory entries): `1 passed (6.0m)`.
  - TEST-O05 (phone editor, changed): `1 passed (2.3m)`.
  - TEST-EX11: run 1 failed — the save dialog of a swimming outline offered the football topics (the dialog did not
    know the section's discipline). Fixed: the dialog takes the discipline the age category route returns for the
    outline's section. Run 2: `1 passed (1.8m)`.
  - ISSUE-847 (panel editor, changed): run 1 failed with a strict-mode violation — the new panel list repeats the
    exercise names. The assertion now looks in the read view (`training-outline-read`). Run 2: `1 passed (1.9m)`.
  - TEST-EX04: run 1 strict-mode violation on the panel's sr-only button text (`{ exact: true }` added); run 2
    `Cannot read properties of undefined (reading 'main')` — the browser sign-in ended the administrator's API token
    (lesson `sign-in-browser-ends-the-api-token`), now read as the coach; run 3 `1 passed (1.9m)`.
  - TEST-EX02: run 1 `toBeFocused` failed — the dialog's own autofocus took the focus from the search field; the sheet
    now focuses it in `onOpenAutoFocus`. Run 2 expected an empty warm-up list, but the own warm-up exercise fits the
    warm-up (test mistake, fixed). Run 3 the axe scan reloads the page and closes the sheet; the `ready` callback now
    opens it. Run 4 `1 passed (2.1m)`.
- `yarn verify`: all 27 steps passed.
- `yarn guard`: no blocking findings.

## Open problems / next steps

- An undone load leaves its copied image file unreferenced (see *Decisions*); a clean-up of unreferenced outline
  image files would cover it and the outline edit's undo alike.
- Phase 2 (exercises of published outlines, `training_library_entries.discipline`, the `AGENTS.md` wording of Q-EX13),
  phase 3 (sharing; Q-EX08 open), phases 4–5 (starter base; Q-EX15 open).
