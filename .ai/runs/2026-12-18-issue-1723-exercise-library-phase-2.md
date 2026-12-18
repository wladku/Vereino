# Run: exercise library phase 2 — exercises of published outlines (#1723)

- **Trigger:** Cezar run `d843c72b-f2a7-43b9-a48a-fedbe1eb5a90` (workflow `vereino-issue`, issue labelled `cezar`), skill `om-auto-fix-issue` with the repo override.
- **Issue:** #1723 (E52-S03), epic #1690, decision D-069. Spec `.ai/specs/2026-12-17-vereino-exercise-library-for-outlines.md`, phase 2.
- **Branch:** `feat/issue-1723-exercises-published-outlines`.
- **Approvals:** Q-EX10 (`training_library_entries.discipline` migration), Q-EX12 (contracts) and Q-EX13 (the `AGENTS.md` training library exception) approved on #1690 (2026-12-17), as the issue and the spec's *Ask First items* record.

## Steps

1. Duplicate guard (`/api/v1/runs`): only this run for 1723. Claimed the issue (assignee, `in-progress`, `🤖` claim comment naming the run, worktree and branch).
2. Read the spec and phase 1's code (PR #1709): `services/library.ts`, `lib/library.ts`, `commands/exercises.ts`, `lib/exercises.ts`, the sheet and its hook.
3. Data: `LibraryEntry.discipline` (default `football`) and index `(tenant_id, status, visibility, discipline)`; migration `Migration20261218000457_training` generated with `yarn mercato db generate` against an unreachable database (never applied), header comment added.
4. Pure logic `lib/library-exercises.ts`: content hash, ref `<entry id>.<part>.<index>.<hash>`, lookup (`changed` on a moved or edited exercise), credit and origin of a loaded copy, the search query schema, the BR-EX2a rules (tag filters leave outline exercises out; an age category value matches the template label). Unit tests at 100 %.
5. SQL `searchLibraryExercisePositions` (`data/queries.ts`): listed entries at the viewer's visibilities, parts expanded with `jsonb_array_elements … with ordinality`, filters, ranking by the entry's Bayesian score.
6. `trainingLibrary`: `searchExercises`, `outlineExercise`, `viewExercise`, `readExerciseImage`, `setDisciplines`; `publish` stores the discipline of the outline's section.
7. Routes `GET /api/training/library/exercises`, `…/[ref]`, `…/[ref]/image`; `training.outlines.load_exercise` accepts `source.kind = outline` (404 `exercise_not_found` when not visible, 409 `exercise_changed` when changed); new error code `exercise_changed`.
8. CLI `yarn mercato training library-disciplines [--dry-run]` (`services/library-disciplines.ts`): clubs through `clubCoreClubList` (shell caller), each club's published outlines' section disciplines set on its entries in that club's scope.
9. UI: the sheet has tabs "Mine and club" and "Library" (the second only while the library answers); the Library tab searches, filters (part, discipline, age category, topic/equipment/players with the note), sorts by rating, uses or newest, loads with the `outline` source; a 409 `exercise_changed` flashes and reloads the list. en/pl catalogs.
10. `AGENTS.md`: the `training` library exception names the exercise search, the outline-source load and the shell `library-disciplines` (Q-EX13).
11. Isolation: probes for the three routes; `seed-training.ts` records `libraryExercise` (the ref of club B's shared exercise).
12. TEST-EX05 (API + phone sheet).

## Decisions

- **Ref format** `<uuid>.<part>.<index>.<16 hex>`: URL-safe, fits `origin.ref` (≤ 200), validated by one regex; the hash covers name, minutes, organisation, coaching points and the image position, not the origin credit and not the entry's `updated_at` (DD-EX04).
- **Credit of a loaded outline exercise:** the exercise's own origin club, else the club the outline was adapted from, else the publishing club (DD-EX03: a club name only).
- **Age category filter** takes a template value (as the spec's API does) and matches entries whose label is that value's template label (BR-EX2a); the sheet offers the chosen discipline's template values.
- **`source=shared|starter`** are accepted and answer an empty page until phases 3–4, so the contract does not change later.
- **Sheet tabs** stay one tree while the availability probe resolves (the "Mine" tab keeps its search and focus); the probe sends `OWN_FORBIDDEN_HEADERS` so a coach without `training.library.use` gets no 403 toast.

## Files

See the PR diff: `packages/app/src/modules/training/{data,lib,services,commands,api,components,cli.ts,i18n,migrations,README.md}`, `packages/app/.ai/qa/tests/{training/TEST-EX05…,_fixtures/isolation/…}`, `AGENTS.md`, the spec changelog file.

## Commands and results

- `yarn mercato db generate` (unreachable `DATABASE_URL`): `training: generated Migration20261218000457_training.ts` — never applied.
- `npx jest src/modules/training/lib --coverage`: 86 passed; `library-exercises.ts`, `exercises.ts`, `error-codes.ts` at 100 % lines, branches, functions.
- `yarn test:integration:vereino --filter TEST-EX05`: `1 passed (2.2m)`; again after adding the axe scan of the Library tab (en/pl, light/dark, 375 px): `1 passed (2.4m)`.
- `yarn test:integration:vereino --filter ISSUE-628-cross-club-isolation` (TEST-EX09's library part, the new probes): `1 passed (5.6m)`.
- `yarn test:integration:vereino --filter TEST-EX02` and `--filter TEST-EX04` (the sheet's older tests, now with tabs): both passed.
- First `yarn verify`: failed at `glossary:check` — `"training.exercises.library.emptyTagged" names the default words for people and lacks the variant(s) …__instruction, …__classes` (same for `tagFiltersNote`). Added the `__instruction`/`__classes` variants ("participants"/"uczestników"); `yarn verify --from glossary:check`: `all 15 step(s) passed`.
- Final full `yarn verify` and `yarn guard`: see the PR description.

## Open problems / next steps

- Phases 3–5 (sharing exercises, starter bases) are out of scope.
- `library-disciplines` must be run once on each instance after this migration is applied (owner, at deploy).
