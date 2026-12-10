# Run — issue #1342: SZSP default dictionary from PZPN's manuals

- **Trigger:** cezar `vereino-issue` run `8082b6c2-e462-49cf-96df-fd5adeeee029` (label `cezar` on #1342, owner-filed 2026-12-08).
- **Issue / spec / branch:** #1342 (epic #1016); `.ai/specs/2026-12-02-vereino-szsp-copy-view-and-reminders.md` (Q-SZ01, REQ-SZ05, J-SZ03); branch `feat/issue-1342-szsp-default-dictionary`.
- **Skill:** `om-auto-fix-issue` with the repo-local override (feature with a covering spec and owner-recorded scope: no migration, no dependency, no contract change).

## Steps

1. Duplicate guard: no other queued or running run for #1342. Claimed the issue (assignee, `in-progress`, 🤖 comment naming the run).
2. Read the current default (`2026-12-06-provisional`), its service, the seed, TEST-SZ02/TEST-SZ04 and the open PR #1316 (#1306, "Update to the new default").
3. New default `2026-12-08-pzpn-manual` in `activities/lib/szsp-dictionary.ts`: the 13 subtypes of PZPN's table under Trening, Mecz, Obóz sportowy (zgrupowanie); legend types "Trening na pełnym obszarze (Junior C)" and "Wydarzenie zagraniczne" unchanged. `SZSP_KIND_DEFAULTS` and `SZSP_KIND_TOPICS` as the issue asks.
4. Unit tests (`szsp-dictionary.test.ts`), TEST-SZ04 and TEST-SZ02 updated; spec (REQ-SZ05, J-SZ03, Q-SZ01, Q-SZ02 note, risk row, TEST-SZ04 row) and one changelog file.

## Decisions

- **New codes wherever the meaning moved; no code reused.** `trening_zwykly` (not a relabelled `trening_regularny`), `mecz_gra_wewnetrzna` under Mecz (not `trening_mecz` moved from Trening: a session storing `trening`/`trening_mecz` would turn into an unknown pair), `mecz_turniej` (not `turniej`, a type in `2026-12-02-provisional`: re-parenting it would break a session storing it as its type), `oboz_*` for the camp subtypes. `oboz` and `mecz_mistrzowski` keep their codes (same meaning; `mecz_mistrzowski` unchanged, `oboz` relabelled only).
- **Why this is the safe path with PR #1316:** its plan inserts missing codes, rewrites only entries still equal to an earlier default and never touches entries the club changed or added. With new codes, nothing a session stores changes meaning: the new subtypes are added; the old `trening_regularny`, `trening_mecz`, `mecz_ligowy` are no longer in the default. Note for the owner: #1316 as written soft-deletes an old default entry that is unused and unchanged (owner rule 1 "Removed" on #1306), while #1342 point 2 says old codes stay. Used or club-edited entries are kept either way; the two documents differ only for unused, unchanged old entries. Flagged in the PR body; whichever of #1316 and this PR merges second appends `2026-12-06-provisional` (frozen) and this version to `SZSP_DEFAULT_HISTORY`.
- **Topics:** "gra wewnętrzna" moves with its subtype to `mecz_gra_wewnetrzna`; `mecz_kontrolny`, `oboz_mecz_kontrolny` propose "mecz kontrolny", `mecz_dodatkowy` "mecz dodatkowy" (D-050 §2). `SZSP_KIND_TOPICS` keeps only `sparring: 'sparing'`: the old `match: 'mecz kontrolny'` override existed for a match filed as a training; under Mecz it would wrongly replace "gra wewnętrzna" or "mecz dodatkowy".
- **Kinds and billable:** Trening subtypes `training`, billable; Mecz subtypes (incl. the internal game) `match`, not billable; Obóz training subtypes `training`, Obóz "Mecz kontrolny" `match`, all not billable (still a guess, criteria 7.13.9).
- **Positions:** new Trening subtypes 12–18, so a club seeded earlier sees them before its old `trening_regularny` (20) / `trening_mecz` (30); `mecz_mistrzowski` keeps 60, the other Mecz subtypes 62–68, Obóz subtypes 82–88.

## Files changed

- `packages/app/src/modules/activities/lib/szsp-dictionary.ts`
- `packages/app/src/modules/activities/lib/__tests__/szsp-dictionary.test.ts`
- `packages/app/.ai/qa/tests/activities/TEST-SZ04-szsp-event-type.spec.ts`
- `packages/app/.ai/qa/tests/activities/TEST-SZ02-szsp-view-and-marks.spec.ts`
- `.ai/specs/2026-12-02-vereino-szsp-copy-view-and-reminders.md`
- `.ai/specs/changelog/2026-12-02-vereino-szsp-copy-view-and-reminders/2026-12-08-issue-1342-pzpn-manual-subtypes.md`

## Commands and results

- `npx jest src/modules/activities/lib/__tests__/szsp-dictionary.test.ts` — 30 passed.
- `yarn verify` — first run failed at `typecheck:qa` (`TEST-SZ04-szsp-event-type.spec.ts(74,12): error TS18048: 'seeded.items' is possibly 'undefined'.`), fixed with `?.`; then `format:check` failed (2 files), fixed with `yarn format`; `yarn verify --from format:check` — all steps pass (incl. test, test:scripts, build).
- `yarn test:integration:vereino --filter TEST-SZ04` — 1 passed (1.6m).
- `yarn test:integration:vereino --filter TEST-SZ02` — 1 passed (1.6m).

## Open problems / next steps

- Reconcile `SZSP_DEFAULT_HISTORY` with PR #1316 when the second of the two merges.
- The billable flags stay provisional until SZSP's coach-pay rule is seen.
