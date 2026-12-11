# Run: #1296 — Android release shows how old the ANDROID_TRUSTED_ORIGINS list is

- **Trigger:** cezar run `81921f07` (workflow `vereino-issue`, skill `om-auto-fix-issue`), 2026-12-08.
- **Issue:** #1296 (owner, follow-up of the owner review on PR #1254, #1241). Labels `enhancement`, `security`,
  `priority-low`, `risk-low`.
- **Branch:** `feat/issue-1296-android-origins-date`.
- **Spec:** `.ai/specs/2026-12-03-vereino-google-play-android-app.md` (J-GP06 step 1, Q-GP10); changelog file
  `.ai/specs/changelog/2026-12-03-vereino-google-play-android-app/2026-12-08-issue-1296-origins-list-date.md`.

## Steps

1. Duplicate guard: two earlier runs for 1296 (`e4f47e48`, `ae0a2c0b`) were `done`; this was the only running one.
   Run `e4f47e48` had stopped because PR #1254 was still open; it is merged now (`cd35a29ab`), so the prerequisite holds.
2. Claimed the issue (assignee, `in-progress`, `🤖` claim comment naming this run, worktree and branch).
3. Chose the issue's second option, the dated first line `# YYYY-MM-DD` in the secret, over a `workflow_dispatch` date
   input: the date travels with the list it describes, so a release cannot pair a fresh date with an old list, and no
   new required input is added to the release form.
4. `scripts/android-origins.mjs`: new `isCalendarDate`, `oneMonthAfter`, `originsAge`, `parseOriginsInput`;
   `parseClubOrigins` skips `#` lines; `loadClubOrigins` returns `{ origins, date }` and takes `today`; `runCli` takes
   `now`. `check-origins` requires the date line and prints the date and age; `write` prints `origins_date` and
   `origins_age` (`fresh` | `stale` | `unknown`).
5. `.github/workflows/android.yml` release summary prints the date and warns (summary text and `::warning::`) on a stale
   or undated list, unless the list is empty (the existing 0-origins warning covers that).
6. `docs/ops/android-release.md`: release step 1 writes the date line (`{ echo "# $(date -u +%F)"; yarn mercato
   club_core list-origins; } > file`), validity rules, step 3 and troubleshooting.
7. Unit tests in `packages/app/scripts/__tests__/android-origins.test.mjs`.

## Decisions

- **Undated list:** `write` accepts it (a secret set before this change must not break a release) and reports age
  `unknown`, which the summary warns on; `check-origins`, the operator's step before setting the secret, refuses it.
- **"Older than one month":** calendar month, clamped to the month's last day (2026-01-31 → 2026-02-28); the list is
  `fresh` through that day and `stale` after.
- **Future date:** refused (a typo would otherwise hide staleness).
- `club_core list-origins` output is unchanged (its contract stays origins only); the operator adds the date line.

## Commands and results

- `node --test --experimental-test-coverage --test-coverage-include=../../scripts/android-origins.mjs scripts/__tests__/android-origins.test.mjs`
  (in `packages/app`): 28 tests pass; `android-origins.mjs` 100 % lines, branches, functions.
- `yarn spec-changelogs:check`: valid.
- `yarn verify`: first run failed at `format:check` (`packages/app/scripts/__tests__/android-origins.test.mjs is not formatted`); after `yarn format`, `yarn verify --from format:check` passed all 21 remaining steps (the first 6 had passed).
- No integration tests: the change touches no route, command, subscriber or page.

## Open problems / next steps

- The owner adds the date line the next time they set `ANDROID_TRUSTED_ORIGINS` (release step 1); until then a release
  summary warns "undated club origins".
