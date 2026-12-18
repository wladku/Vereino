# Run: section vocabulary phase 4 — the club override (#1740)

- **Trigger:** cezar `vereino-issue` run (task `f571121b`), issue #1740 labelled `cezar` (2026-12-18).
- **Spec:** `.ai/specs/2026-12-16-vereino-section-vocabulary-for-roles.md`, phase 4 (REQ-SV11; epic E48, #1649; D-065).
- **Issue:** #1740. **Branch:** `feat/issue-1740-club-vocabulary-override` from `main` (20df89a17).
- **Ask First:** Q-SV09 (two additive nullable columns) and Q-SV11 (contract fields and error codes) approved by the owner on #1649 (`## Owner decision`, 2026-12-18, `OWNER`). No new module, no dependency.

## Steps

1. Duplicate guard: no other queued or running run for #1740. Claimed the issue (assignee, `in-progress`, `🤖` claim comment naming the run, worktree and branch).
2. Data: `Section.vocabulary` and `ClubSettings.clubVocabulary` (text, nullable); `yarn db:generate` offline (snapshot present; `DATABASE_URL` pointed at a closed port, generated `packages/app/.env` deleted), migration rewritten in the house style (`lock_timeout`, `drop column if exists`).
3. Rules: `lib/vocabulary.ts` — a section's override wins over its discipline's default, the club-wide override over the derived rule; an unknown stored id counts as no override. `services/vocabulary.ts` reads both overrides in the caller's scope; the public section page passes the section override.
4. Contracts: sections create/update take `vocabulary` (422 `section_vocabulary_unknown` at the field), the list item and the update answer carry it; settings take and answer `clubVocabulary` (422 `club_vocabulary_unknown` at the field); undo snapshots restore both. OpenAPI descriptions updated; error codes and pl/en messages added.
5. UI: the section form's Details group and the club settings page's Club group gain the select ("Domyślnie dla dyscypliny" / "Automatycznie" + the three vocabularies). `@vereino/ui` gains `reloadVocabulary()` so a save refreshes the page's cached vocabulary map.
6. Tests: unit tests for the override rules (club_core lib), the settings defaults, and the store `reload` (100 % coverage in `@vereino/ui`); integration test TEST-SV08 (API + browser, pl/en, 375 px).

## Decisions

- Response shapes: the spec names "existing response plus `vocabulary`"; the section update answer gains `vocabulary` (own schema `sectionUpdateResponseSchema`, the shared `updateResponseSchema` of other routes stays), the list item gains it, the settings answers gain `clubVocabulary` through the settings values.
- The spec's route `PUT /api/club_core/sections/{id}` is the CRUD route `PUT /api/club_core/sections` with `id` in the body; no new route.
- `club_core.vocabulary.sport` ("Sport — trener i zawodnicy") joins the glossary stays-list: an option label that names the words it picks must keep them.
- A person's words fall back to the overridden club words (REQ-SV04 "else the club's").
- The spec is not moved to `implemented/` here: the open docs PR #1741 rewrites the same status line and Open Questions; the move follows once it merges.

## Files changed

- `packages/app/src/modules/club_core/`: `data/entities.ts`, `data/validators.ts`, `migrations/Migration20261218161051_club_core.ts`, `migrations/.snapshot-open-mercato.json`, `lib/vocabulary.ts`, `lib/settings.ts`, `lib/error-codes.ts`, `services/vocabulary.ts`, `services/settings.ts`, `services/public-site.ts`, `commands/sections.ts`, `commands/settings.ts`, `api/shared.ts`, `api/sections/route.ts`, `api/settings/route.ts`, `components/SectionForm.tsx`, `components/ClubSettingsForm.tsx`, `components/sections-shared.ts`, `i18n/{pl,en}.json`, `lib/__tests__/{vocabulary,settings}.test.ts`
- `packages/ui/src/i18n/vocabulary.ts`, `packages/ui/src/__tests__/vocabulary.test.mjs`
- `packages/app/scripts/check-glossary.vocabulary-stays.json`
- `packages/app/.ai/qa/tests/club_core/TEST-SV08-vocabulary-override.spec.ts`, `packages/app/.ai/qa/tests/_fixtures/disciplines.ts`
- `BACKWARD_COMPATIBILITY.md` §2 (additive entry for the new fields, codes and the `@vereino/ui` export)
- `.ai/specs/changelog/2026-12-16-vereino-section-vocabulary-for-roles/2026-12-18-issue-1740-phase-4.md`, this run log

## Commands and results

- `yarn workspace @vereino/ui test` → 100 % lines/branches/functions.
- `npx jest club_core/lib/__tests__/{vocabulary,settings}.test.ts` → 33 passed.
- `yarn generate`, `yarn typecheck` → clean.
- `yarn format:check` (after `yarn format`), `glossary:check`, `contracts:check`, `qa-texts:check`, `typecheck:qa`, `i18n:check-hardcoded --strict`, `ds:check`, `settings-prefixes:check` → pass.

- `yarn test:integration:vereino --filter TEST-SV08` → 1 passed (2.8m). Regressions: `--filter TEST-AD04` (section form) → 1 passed (2.4m); `--filter TEST-SV03` (vocabulary map) → 1 passed (2.7m).
- `yarn verify` run 1: every step up to `test` passed; `test` failed in `@vereino/ui`:
  `✖ reload reads a cached map again, keeps it on a failure and starts nothing while a read runs (#1740)` — `Error: offline`. The test built its rejected answer eagerly (`Promise.reject` in an array read later), which node reports as an unhandled rejection; the answers are lazy functions now (370 pass, 100 %). Resumed with `yarn verify --from test`.
- `yarn verify --from test` run 2: `FAIL src/modules/club_core/lib/__tests__/error-codes.test.ts` — the declared code list gained `section_vocabulary_unknown` and `club_vocabulary_unknown`; the expected list is updated. Resumed with `yarn verify --from test`.
- `yarn verify --from test` run 3 → `test`, `test:scripts`, `build` pass; final full `yarn verify` → `all 27 step(s) passed`.
- `yarn guard` → `No blocking findings.`
- No new lesson (both gate failures were ordinary test updates); no Open Mercato finding.

## Open problems / next steps

- After #1741 merges: set the spec's status to `Implemented` and move it to `.ai/specs/implemented/` (every phase has landed).
