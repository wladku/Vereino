# Run log: issue #1680, section vocabulary phase 1 (D-065)

- **Goal and trigger:** Cezar run `60109c19-87f2-4767-afb4-53d6abb283cb` (workflow `vereino-issue`, issue labelled `cezar`). Build phase 1 of `.ai/specs/2026-12-16-vereino-section-vocabulary-for-roles.md`: the vocabulary foundation and the session and group pages.
- **Spec / issue / branch:** spec above (epic #1649, story #1653); issue #1680; branch `feat/issue-1680-vocabulary-foundation-session-group`.
- **Approvals:** Q-SV10 (the phase 1 contracts: route, DI services, exports, template field, variant keys) is recorded as approved by the `## Default applied` comment on #1649, which the owner's issue #1680 names as the answer. Q-SV09 and Q-SV11 (phase 4) are still open, so the run adds no migration and builds nothing of phase 4.

## Steps

1. Duplicate guard: no other queued or running run for #1680. Claimed the issue: assignee, `in-progress`, and a `🤖` claim comment naming this run.
2. `@vereino/core` `vocabulary.ts`: the catalogue (`sport`, `instruction`, `classes`), the words, `vocabularyKey`, `parseVocabularyKey`, `clubVocabulary`, `personVocabulary`, `pickVocabularyKey`. Added `vocabulary` to `DisciplineTemplate` (football `sport`, swimming `instruction`, other `classes`). Unit tests at 100 %.
3. `check-glossary.mjs` gained the vocabulary rule (REQ-SV12). The inventory is every key whose Polish value matches `trener|zawodni` or whose English value names coach(es)/player(s) as a whole word. The rule covers `VOCABULARY_MODULES = ['activities', 'groups']`. The stays-list is `scripts/check-glossary.vocabulary-stays.json` (audit, SZSP and PZPN keys); a stale entry fails. The check prints the coverage per module.
4. Wrote the `__instruction` and `__classes` variants of all 127 inventory keys of `activities` (111) and `groups` (16), in `pl.json` and `en.json`. The `activities` count left after the 13 stays entries is 111.
5. `club_core.vocabulary` (DI, `services/vocabulary.ts`) with the pure rules in `lib/vocabulary.ts` (jest, 100 %). It also declares the optional `groups.personSections` contract. `groups/services/person-sections.ts` implements that contract and is registered in `groups/di.ts`. Added `GET /api/club_core/vocabulary` with metadata and OpenAPI, plus its isolation probe (`read`) in `inventory/club_core.json`.
6. `@vereino/ui` gained the following:
   - `vocabularyT` (asks for the variant without the call site's fallback);
   - `parseVocabularyMap` and `sectionVocabulary`;
   - a shared per-page store, and the `useVocabulary(call)` hook built on it;
   - `VocabularyScope`, `SectionVocabularyScope` and `useVocabularyT(t)`.

   Tests at 100 %.
7. Page wiring:
   - `ClubSessionPage` (`Session`) computes the session section's vocabulary and wraps its page in `VocabularyScope`.
   - `ClubAttendancePage` wraps `AttendanceSheet` in `SectionVocabularyScope`, and `ClubGroupPage` wraps `Roster` the same way.
   - Every component of those trees reads `useVocabularyT(useT())`. Outside a scope that is the plain `t`, so shared components (coach picker, dialogs) are unchanged elsewhere.
8. Integration tests:
   - `TEST-SV03` (`club_core/`): the map per caller and per club, and 401.
   - `TEST-SV04` (`activities/`): a swimming versus a football session and group in the browser, both locales, 375 px and desktop, plus the axe scan in light and dark.
   - `TEST-SV05` (`activities/`): a football-only club is unchanged, and the stored notice keeps the base `bodyKey`.

   Shared fixture: `_fixtures/vocabulary.ts`.
9. Spec: the status line became `In progress` (defaults applied; Q-SV09 and Q-SV11 still wait). The `useVocabulary` sentences now name `@vereino/ui`, and the phase change is in its own changelog file.

## Decisions

- **`useVocabulary` in `@vereino/ui`, not `@/modules/foundation`:**
  - The foundation `index.ts` is server-side and loaded by plain Node, and no client file imports it. A React hook with the platform client there would pull server code into the browser bundle.
  - `@vereino/ui` takes the API client as an argument (the `useGrantedFeatures` and member navigation features pattern) and caches the map per page load, without react-query.
  - The deviation is recorded in the spec changelog.
- **A scope context instead of passing `vocabulary` to every call:**
  - The platform `I18nProvider` builds `t` from its dictionary, so a nested provider cannot wrap it.
  - `VocabularyScope` plus `useVocabularyT(useT())` vary every text of a section-scoped tree, including dynamic keys such as `activities.club.attendance.role.${role}`.
  - Pages still set the scope explicitly from the record's `sectionId`, as the spec asks. The spec's rejection of a page-shell context concerned widgets outside the page tree, which phase 1 does not touch.
- **Placeholders do not count as words** (`{coach}` in "{name} will cover for {coach}"). Without this, parameter names put keys without any visible football word into the inventory, and every English variant that keeps the placeholder would fail.
- **Two Polish `classes` variants are reworded to avoid "zajęcia"** (glossary rule 1 pairs it with English "session"): `errors.coach_not_candidate` and `errors.departure_handover_coach_invalid`.
- **`errors.coach_cancel_disabled` variants do not quote the club setting label.** The label is `club_core`'s and gets its variants in phase 2.
- **Glossary rule 2 keys** (Polish already "Prowadzący", English "Coach") repeat the Polish base in the Polish variants and change only English, as the spec's stays-list row says.

## Files changed

- `packages/core/src/vocabulary.ts`, `disciplines.ts`, `index.ts`, `__tests__/vocabulary.test.mjs`
- `packages/app/scripts/check-glossary.mjs`, `check-glossary.vocabulary-stays.json`, `__tests__/check-glossary.test.mjs`
- `packages/app/src/modules/activities/i18n/{pl,en}.json`, `groups/i18n/{pl,en}.json`
- `packages/app/src/modules/club_core/{di.ts,lib/vocabulary.ts,lib/__tests__/vocabulary.test.ts,services/vocabulary.ts,api/vocabulary/route.ts}`
- `packages/app/src/modules/groups/{di.ts,services/person-sections.ts}`
- `packages/ui/src/i18n/{vocabulary.ts,use-vocabulary.tsx}`, `src/index.ts`, `src/__tests__/vocabulary.test.mjs`
- the session, attendance and group page components in `activities/components/**` and `groups/components/**` (`useVocabularyT`)
- `packages/app/.ai/qa/tests/_fixtures/{vocabulary.ts,isolation/inventory/club_core.json}`, `club_core/TEST-SV03-*.spec.ts`, `activities/TEST-SV04-*.spec.ts`, `activities/TEST-SV05-*.spec.ts`
- `.ai/specs/2026-12-16-vereino-section-vocabulary-for-roles.md`, `.ai/specs/changelog/2026-12-16-vereino-section-vocabulary-for-roles/2026-12-16-issue-1680-phase-1.md`

## Commands and results

- `yarn workspace @vereino/core test`: pass, 100 % (`vocabulary.ts`, `disciplines.ts`)
- `yarn workspace @vereino/ui test`: pass, 100 %
- `node --test scripts/__tests__/check-glossary.test.mjs` with coverage: 22 pass, `check-glossary.mjs` 100 %
- jest `club_core/lib/__tests__/vocabulary.test.ts`: 7 pass, 100 %
- `yarn glossary:check`: `activities` 111/111, `groups` 16/16, 0 problems
- `yarn typecheck`, `yarn typecheck:qa`, `route-isolation:check`, `di-commands:check`, `contracts:check`, `qa-texts:check`: pass
- Integration and `yarn verify`: see *Results* below.

## Results

- `yarn test:integration:vereino --filter TEST-SV03`: first run failed at the 401 check. `Expected: 401 Received: 200`: the shared Playwright request context keeps the cookies of earlier sign-ins. Fixed with a fresh context; then `1 passed (1.9m)`.
- `--filter TEST-SV04`:
  - first run failed: `locator('dt').filter({ hasText: 'Instructor' })` was not found, because the `en` pass rendered Polish. The club's `defaultLocale` wins over the cookie (lesson `member-pages-locale-follows-the-member-not-the-cookie`, recurrence recorded).
  - after the fix: `1 passed (2.1m)`; again after a lint rename: `1 passed (2.3m)`.
- `--filter TEST-SV05`:
  - failed twice with `Expected: 200 Received: 401` on the coach's cancellation after `signInBrowser`, which ends the coach's API tokens. A fresh `getAuthToken` with the new password still answered 401.
  - Moved the cancellation (of a later session) before the browser sign-in: `1 passed (1.9m)`; again after the lint fix: `1 passed (1.9m)`.
- `yarn verify`:
  - first run failed at `lint`: `react-hooks/rules-of-hooks` on a test helper named `useLocale`. Renamed it to `switchLocale`.
  - `--from lint`: all 23 steps passed; final full run: `[verify] all 27 step(s) passed`.
- `yarn guard`: no blocking findings.

## Open problems / next steps

- Phase 2: the club-wide and person rules, the remaining 12 modules, the member context switcher (`*.nav.contextCoach` variants already exist for `activities` and `groups`), and widening `VOCABULARY_MODULES`.
- Phase 3: messages. The variants of the `activities` notification and e-mail keys exist, but the producers still store the base keys.
- Phase 4 waits for Q-SV09 and Q-SV11.
