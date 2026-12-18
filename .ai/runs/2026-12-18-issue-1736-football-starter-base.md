# Run: issue #1736 — exercise library phase 4, the football starter base

- **Trigger:** Cezar `vereino-issue` run (task `f83aa793-6761-4680-ac14-282aad21cd70`), issue #1736 labelled `cezar`, 2026-12-18.
- **Spec:** `.ai/specs/2026-12-17-vereino-exercise-library-for-outlines.md`, phase 4 (E52-S05). Ask First Q-EX12 (CLI `starter-sync`) and Q-EX13 (AGENTS.md library exception, already naming `training starter-sync`) approved on #1690.
- **Branch:** `feat/issue-1736-football-starter-base`.

## Steps

1. Duplicate guard: no other queued/running run for #1736. Claimed the issue (assignee, `in-progress`, 🤖 comment naming this run).
2. Read phase 3 code: `training_library_exercises` already holds `kind = starter`, `starter_key` and the unique `(tenant_id, starter_key, language)`; the search, read and load already handle `source: starter`. Phase 4 only needed the content, the sync and the tests.
3. `lib/starter.ts` (pure): file name parsing, `checkStarterFile` (schema, discipline/language match, unique keys, source of every exercise, tags in the discipline's lists, template age categories only), `starterCredit`, `starterHash`, `planStarterSync` (add / change / restore / remove / unchanged).
4. `trainingLibrary.syncStarter` (one transaction, configured library scope only), `services/starter-sync.ts` (reads `data/starter/*.json`, or one `--file`), CLI `training starter-sync [--discipline] [--file] [--dry-run]`.
5. Content: `data/starter/football.pl.json`, 60 exercises (15 warm-up, 35 main, 10 cool-down; Skrzat–Młodzik), written in Vereino's own words with AI assistance, no source text pasted; three sources (`pzpn-u6-u13`, `pzpn-gry-zabawy`, `fifa-grassroots`) named "Na podstawie idei: …".
6. Licence check record `.ai/specs/research/2026-12-18-starter-base-sources.md` (titles checked on pzpn.pl by web search; no open licence found for any → ideas only; L-EX3 pending).
7. Tests: `lib/__tests__/starter.test.ts` (100 % of `lib/starter.ts`), `data/__tests__/starter-files.test.ts` (content files pass the check, ≥ 60 football exercises across the planned parts and ages, every source key appears in the licence record), TEST-EX08 integration.
8. Docs: README, BACKWARD_COMPATIBILITY.md (CLI + file format), spec changelog file, OpenAPI description of the search's `source`.

## Decisions

- **No `football.en.json`:** the exercise search has no language filter, so a second language would show every starter exercise twice to every club. Left for a follow-up that filters starter rows by the reader's language (recorded in the spec changelog and the PR).
- **`--file <path>`** added to the CLI (additive) so TEST-EX08 can sync a changed set without editing the repository's file; its extra exercise sits beside the real 60, so the real rows are never removed by the test.
- **Restore on return:** a `removed` row whose key is back in the file is listed again (a moderation `remove` of a starter row is therefore undone by the next sync; the right fix for a bad starter exercise is a PR to the file). A row hidden after reports stays hidden.
- **A key used by another discipline's row** (same language) stops the sync with an error instead of moving the row.
- The content-file test lives in `data/__tests__` because `lib/` may not do I/O (S4.9 lint rule).

## Commands and results

- `npx jest src/modules/training/lib/__tests__/starter.test.ts --coverage` → 12 passed; `lib/starter.ts` 100 % statements/branches/functions/lines.
- `yarn generate` → ok; `yarn typecheck` → no errors.
- `yarn test:integration:vereino --filter TEST-EX08` → `1 passed (2.6m)`.
- `yarn verify` → see the PR (run after the commit).

## Open problems / next steps

- Q-EX15 reviews pending on the PR: coaching sense by a licensed coach (UEFA C+), BR-EX5 by a second reviewer. BR-EX5 says the PR is not merged until they pass.
- ⚠ L-EX3 blocks the production release (not the build).
- Operators run `yarn mercato training starter-sync` after `library-init` on every instance and after each content change.
- Follow-up: a language filter for starter rows, then `football.en.json`; phase 5 (swimming, other).
