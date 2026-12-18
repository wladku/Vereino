# Run: #1743 — exercise screens say "konspekt"

- **Goal and trigger:** cezar task `7d722e0e` (vereino-issue, om-auto-fix-issue) for issue #1743, filed from the owner's QA of PR #1735: the shared-exercise screens reused outline texts.
- **Issue / branch:** #1743, `fix/issue-1743-exercise-wording`. Spec: `.ai/specs/2026-12-17-vereino-exercise-library-for-outlines.md` (changelog file `2026-12-18-issue-1743-exercise-wording.md`).

## Steps

1. Duplicate guard: the earlier run `699dc1a5` was `done` (it stopped because #1735 was open); #1735 has merged (`444e423bb`). Claimed the issue (assignee, `in-progress`, claim comment).
2. Listed every i18n key rendered by `ExerciseSharePanel`, `LibraryExercisePage` (with `RatingStars`, `ReportForm`, `LibraryExerciseView`) and `PublicLibraryExercise`, and the messages of the three codes; kept the texts that really mean the outline (`loadHint`, `openOutline`, `outlineTopic`, `source.outline`: they name the outline the exercise comes from or goes to).
3. Errors: a second table `exerciseErrorCodes` in `lib/error-codes.ts` (same codes and statuses, `training.errors.exercise_*` message keys) bound as `trainingExerciseErrors`; `libraryErrorsFor(subject)` in `api/errors.ts` picks it. `rateOf`/`reportOf` in `services/library.ts` already know the subject; `ensureLibraryTerms` takes the subject from its two callers (outline and exercise publish commands).
4. UI: new keys `training.exercises.share.terms`, `training.exercises.share.clubLevel`, `training.library.rating.exerciseAfterUse` (Polish neuter "je … było użyte"), `training.library.report.exerciseTitle`, `training.exercises.library.off`, `training.public.exerciseLoading`, `training.public.exerciseError`; `RatingStars` gets a `subject` prop like `ReportForm`.
5. Tests: unit test of `exerciseErrorCodes` (codes, statuses, keys in both catalogs, no "konspekt"/"outline"); TEST-EX06 and TEST-EX07 assert the exercise message of the three codes.

## Decisions

- A second error table instead of a message override in the foundation factory: no change to the shared primitive, and `contracts:check` keeps validating the one module table (`errorCodes`).
- The terms version and licence are unchanged (issue scope); only the checkbox wording names the exercise.

## Commands and results

- `npx jest src/modules/training/lib/__tests__/error-codes.test.ts`: 2 passed.
- `yarn typecheck`, `yarn typecheck:qa`: exit 0.
- `yarn test:integration:vereino --filter TEST-EX06`: 1 passed (2.3m).
- `yarn test:integration:vereino --filter TEST-EX07`: 1 passed (2.7m).
- `yarn verify`: all 27 steps passed.
- `yarn guard`: no blocking findings.

## Open problems / next steps

- No screenshots: the change swaps texts only; the catalogs and the EX06/EX07 assertions show them. The owner may glance at the exercise share panel, `/club/training/library/exercises/[ref]` and `/library/e/[id]` in Polish.
- No lesson: nothing new beyond the fix itself.
