# Run — #1738 starter sets for swimming and other disciplines (exercise library phase 5)

- **Trigger:** cezar `vereino-issue` run (issue labelled `cezar`, 2026-12-18T23:00Z); skill `om-auto-fix-issue` with the repo-local override.
- **Issue / spec:** #1738 (E52-S06); `.ai/specs/2026-12-17-vereino-exercise-library-for-outlines.md`, *Phase 5*.
- **Branch:** `feat/issue-1738-starter-sets-swimming-disciplines` (cezar worktree).
- **Goal:** ship `swimming.pl.json` (~30) and `other.pl.json` (~20) for the phase 4 `starter-sync`, with the licence check and review record; TEST-EX08 rerun with the new files; TEST-EX11.

## Steps

1. Duplicate guard: no other queued or running run for #1738. Claimed the issue (assignee, `in-progress`, `🤖` claim comment naming this run).
2. Read phase 4 (#1736, `3334caf5d`): `lib/starter.ts`, `services/starter-sync.ts`, `football.pl.json`, the licence record, TEST-EX08; read the tag catalogue of `swimming` and `other` (`packages/core/src/exercise-tags.ts`) and the age categories (`disciplines.ts`).
3. Found that the `other` discipline has no template age categories (Q-AD04: the club adds its own), while the phase 4 schema required at least one template category per exercise, so no `other` file could pass. Changed the check: at least one template category when the template has any, none otherwise (`lib/starter.ts`, unit tests for both).
4. Drafted the content (AI-assisted, no source text pasted): swimming 30 exercises (8 warm-up, 17 main, 5 cool-down; water familiarisation → breathing → floating → kicking → the four strokes → starts and turns → endurance; every swimming age category), worded with the `instruction` vocabulary (instruktor, uczestnik); other 20 (7 warm-up, 8 main, 5 cool-down; general games), worded with `classes` (prowadzący, uczestnik). Keys prefixed `sw-` and `ot-` (a key is unique per language across disciplines).
5. Licence record `.ai/specs/research/2026-12-18-starter-base-sources.md` extended with `umiem-plywac` (MSiT "Umiem pływać"), `swim-england-ltsf` (Swim England "Learn to Swim Programme"), `maly-mistrz` (MSiT "Mały Mistrz"), ideas only, and the pending reviews (swimming instructor, general set, BR-EX5).
6. Tests: unit test of the content files (all three files present, keys unique across files, swimming ≥ 30 covering topics, parts and every age category, other ≥ 20 with ≥ 5 per part and no age categories); TEST-EX08 gains a test syncing every file twice and checking each discipline's set for a new club; TEST-EX11 gains the swimming outline's sheet: "Library" tab, discipline swimming, swimming topics and ages only, the starter glide found.
7. README, spec changelog file `2026-12-19-issue-1738-phase-5.md`.

## Decisions

- Spec status stays `In progress`: Q-EX16 keeps it there until the reviews (Q-EX15) and ⚠ L-EX3; AC-EX07 speaks of football only and phase 4 already met it.
- No `en` files, as in phase 4 (the search has no language filter).
- Source programmes chosen as real, public programmes whose ideas the exercises follow; attributions are for the reviewers to confirm (as in phase 4).

## Commands and results

- `npx jest src/modules/training/data/__tests__/starter-files.test.ts src/modules/training/lib/__tests__/starter.test.ts` — first run failed as expected (licence record lacked the new source keys), then 18/18 passed.
- `yarn spec-changelogs:check` — valid.
- `yarn format` — 1 file reformatted.
- Integration and `yarn verify`: see *Results* below.

## Results

- `yarn test:integration:vereino --filter TEST-EX08` — 2 passed (2.8 min).
- `yarn test:integration:vereino --filter TEST-EX11` — first run failed: `getByRole('dialog').getByTestId('training-library-outline-exercise')` expected 1, received 0. The screenshot showed the starter exercise listed; starter and shared rows use the card testid `training-library-shared-exercise`. Fixed the locator; rerun 1 passed (2.3 min).
- `yarn verify` — all 27 steps passed.
- `yarn guard` — no blocking findings.

## Open problems / next steps

- Reviews pending on the PR: the swimming design partner's instructor (30 swimming exercises), a coach or instructor for the 20 general games, a second reviewer for BR-EX5. ⚠ L-EX3 blocks only the production release.
- After merge: run `yarn mercato training starter-sync` on each instance.
