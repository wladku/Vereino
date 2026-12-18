# Run log — exercise library phase 3: sharing exercises (#1690)

- **Goal and trigger:** unattended cezar run (`vereino-issue` workflow, `/om-auto-fix-issue 1690`) building phase 3 of
  `.ai/specs/2026-12-17-vereino-exercise-library-for-outlines.md` (E52-S04): share an own or club exercise with clubs
  on Vereino or the public, rate it after a use, report it, three-club hiding, operator moderation, level, author-name
  and club-deletion handling, the public page `/library/e/[id]`, compliance texts. Phases 1 (#1709) and 2 (#1725) are
  merged; phases 4–5 stay open on #1690.
- **Approvals:** Q-EX10 (`training_library_exercises`), Q-EX11 (`subject` + unique keys on the rating/use/report
  tables), Q-EX12 (contracts), Q-EX13 (AGENTS.md exception) — `## Default applied` owner comment on #1690, 2026-12-17;
  Q-EX08 (new `LIBRARY_TERMS_VERSION`, every author accepts again) and Q-EX15 — `## Owner decision`, 2026-12-17.
- **Branch:** `feat/issue-1690-exercise-library-sharing`.

## Steps

1. Duplicate guard: no earlier queued/running `vereino-issue` run for 1690. Claimed #1690 (assignee, `in-progress`,
   claim comment). Renamed the task branch.
2. Data: `SharedExercise` entity (`training_library_exercises`), `subject` on `LibraryRating`/`LibraryUse`/
   `LibraryReport` with unique `(subject, entry_id, rater_key)`; migration generated with
   `yarn mercato db generate` against an unreachable URL (never applied); table added to `lib/club-tables.ts`.
3. Pure logic `lib/library-shared-exercises.ts` (refs, kinds, shared tags dropping club age categories, share hash,
   credit, origin, schemas) with unit tests at 100 %.
4. `trainingLibrary`: publish/withdraw/search/read/image/rate/report/moderate of shared exercises, subject-aware
   aggregates, uses recorded from outline origins, level job, author strip, rater erasure, club erasure.
5. Commands `training.library.publish_exercise|withdraw_exercise|rate_exercise|report_exercise`; load of `shared`
   sources; routes (publish, rating, report, three public routes); CLI `library-moderate --exercise`.
6. UI: `ExerciseSharePanel` on the exercise page, `RatingStars`, the library exercise page, the public page
   `/library/e/[id]`, shared cards in the sheet's "Library" tab; i18n en/pl.
7. Isolation: club B's exercise shared with the public in `seed-training.ts` (`librarySharedExercise`); probes for
   the six new routes and the widened `[ref]` routes.
8. Integration tests TEST-EX06, EX07, EX10 (library part), EX12.
9. Docs: AGENTS.md training library exception (phase 3), `docs/compliance/ropa.md` A16, `retention.md` R21, module
   README, spec changelog `2026-12-18-issue-1690-phase-3.md`.

## Decisions

- Withdrawal deletes the shared row with its ratings, uses and reports (no withdrawn status kept), as the spec's
  "withdraw" for entries removes them from every reader; re-sharing starts at version 1 again.
- No domain events for shared exercises (phase 1 emits none either); the audit log records each command
  (`training.library_exercise`); the report command is not replayable (free-text note, #1664).
- Separate rate/report commands per subject instead of a `subject` field on the outline commands, so the outline
  contracts stay unchanged.
- The library exercise page loads into an outline through the sheet; it has no outline picker of its own.
- `LibraryExerciseView` fields only outline exercises have became nullable (additive within Q-EX12).
- Pre-existing a11y bug fixed: the exercise form's required chip group put `aria-required` on a `<fieldset>` (axe
  `aria-allowed-attr`, critical); the first axe scan of the exercise page (TEST-EX06) found it. The legend's
  `RequiredMark` states the requirement.

## Commands and results

- `yarn generate` — ok. `yarn typecheck` — exit 0. `npx jest src/modules/training/lib --coverage` — 102 passed,
  100 % lines/branches/functions for every lib file.
- `yarn route-isolation:check` — 453 routes, 928 probes, 0 problems.
- `yarn test:integration:vereino --filter ISSUE-628-cross-club-isolation` — 1 passed (5.0 m).
- `yarn test:integration:vereino --filter TEST-EX06` — first run failed on the axe scan of the exercise page:
  `"exercise share panel (en) (light)": [{ "id": "aria-allowed-attr", "impact": "critical", "nodes": 1 }]` on
  `<fieldset ... aria-required="true" data-testid="training-exercise-form-parts">`; after the fix: passed.
- `yarn lint` — one error `consistent-type-imports` in `commands/library.ts`, fixed.
- `--filter TEST-EX07` — passed. `--filter TEST-EX12` — passed.
- `--filter TEST-EX10` — failed twice on the test's own erasure setup, fixed in the test: first
  `{"code":"departure_handover_required"}` (the leaving coach leads Żaki: `handOver: [{ groupId, toPersonId: null }]`),
  then `{"reasons":[{"code":"account_open"}],"code":"anonymize_blocked"}` (the account is closed first, as TEST-VD08
  does); third run passed (2.4 m).
- Older tests touching changed code: `--filter TEST-EX05`, `TEST-O09`, `TEST-O13` — all passed.
- `yarn test` — 338 suites, 3930 tests passed; `yarn test:scripts`, `typecheck:packages`, `typecheck:qa`,
  `qa-texts:check`, `glossary:check`, `format:check`, `contracts:check`, `ds:check`, `secrets:check`,
  `spec-changelogs:check`, `lessons:check` — ok.
- `yarn verify` — all 27 steps passed.
- `yarn guard` — no blocking findings; one warning (`AGENTS.md` changed: the Q-EX13 exception, approved).

## Open problems / next steps

- Phases 4 (football starter set, `training starter-sync`) and 5 (other disciplines) stay open on #1690.
