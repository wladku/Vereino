# Run log: issue #1682, section vocabulary phase 2 (D-065)

- **Goal and trigger:** Cezar run `74ed72ad-7e9f-4156-b9bf-809cd415ac32` (workflow `vereino-issue`, issue labelled `cezar`). Build phase 2 of `.ai/specs/2026-12-16-vereino-section-vocabulary-for-roles.md`: every other screen, the club-wide and person rules, guardian views.
- **Spec / issue / branch:** spec above (epic #1649, story #1653); issue #1682; branch `feat/issue-1682-every-other-screen-rules`.
- **Approvals:** Q-SV01…Q-SV08, Q-SV10, Q-SV12 by the `## Default applied` comment on #1649 (owner account). Q-SV09 and Q-SV11 (phase 4) still open: no migration, nothing of phase 4.

## Steps

1. Duplicate guard: only this run for #1682. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. `check-glossary.mjs`: `VOCABULARY_MODULES = null` (every module); a module without inventory keys reports no coverage row. Stays-list: the nine `pilot_register` operator keys, `communication.audit.threads.start_direct`, `club_core.settings.groups.pzpn.description` (DD-SV07).
3. Variants (`__instruction`, `__classes`, pl and en) for every remaining inventory key: `club_core` 33, `people` 28, `payments` 16, `open_events` 13, `communication` 9, `facilities` 7, `training` 7, `duties` 4, `enrolment` 3, `account_links` 2, `foundation` 1, `lifts` 1, `web_push` 1. Written by three subagents with disjoint catalogue files (`club_core` finally by the coordinator), each checked by `glossary:check` and `contracts:check`.
4. `@vereino/ui`: `clubVocabularyOf`, `personVocabularyOf`, `ClubVocabularyScope`, `useClubVocabularyT` (the enclosing scope wins, else the club's words); `memberShellLabels` takes the person's coach vocabulary for `contextCoach*` only. The scope context now distinguishes "no scope" (`undefined`) from "scope pending" (`null`); `useVocabularyT` behaves as before.
5. Wiring: the eleven member frames read the map once, pass `personVocabularyOf(map, 'coach')` to the context switcher labels (REQ-SV04) and wrap their pages in the club's words (REQ-SV03); section-scoped parts keep their phase 1 `SectionVocabularyScope`. 42 club-wide panel and member components read `useClubVocabularyT(useT(), apiCall)`; the training print sheet picks `coach__<vocabulary>` with `pickVocabularyKey`.
6. Tests: TEST-SV04 gains the context switcher (the instructor guards a ward, so the switcher shows; "jako prowadzący" in a mixed club); new TEST-SV07 (people list role chip and payment settings title, swimming-only vs mixed club) and TEST-SV09 (guardian: the ward's swimming session in `instruction`, football in base words, the profile in the club's words).

## Decisions

- **Club scope in the frames plus `useClubVocabularyT`**: one rule for member pages and panel pages, and a component inside a section scope still reads the section's words.
- **Role chips of other people use the club's words**: the map (phase 1 contract) carries only the caller's own person words; per-row person words would need a new contract.
- **Not wired in this phase (variants exist, base text shown):** server-translated error messages, e-mails, push, the privacy notice and the public pages (phase 3 resolves server-side texts); platform page titles (`pageTitleKey`, breadcrumbs) and CSV headers (DD-SV08).

## Files changed

- `packages/app/scripts/check-glossary.mjs`, `check-glossary.vocabulary-stays.json`, `__tests__/check-glossary.test.mjs`
- `packages/app/src/modules/*/i18n/{pl,en}.json` (13 modules)
- `packages/ui/src/i18n/{vocabulary.ts,use-vocabulary.tsx}`, `src/member/member-nav.ts`, tests
- member frames and club-wide components of `account_links`, `activities`, `club_core`, `communication`, `duties`, `enrolment`, `facilities`, `groups`, `lifts`, `open_events`, `payments`, `people`, `training`
- `packages/app/.ai/qa/tests/activities/TEST-SV04-*.spec.ts`, `people/TEST-SV07-*.spec.ts`, `people/TEST-SV09-*.spec.ts`
- `.ai/specs/changelog/2026-12-16-vereino-section-vocabulary-for-roles/2026-12-17-issue-1682-phase-2.md`

## Commands and results

- `yarn workspace @vereino/ui test`: 361+ pass, 100 % lines/branches/functions.
- `node --test scripts/__tests__/check-glossary.test.mjs`: 22 pass, `check-glossary.mjs` 100 %.
- `node scripts/check-glossary.mjs`: every module at full coverage, 0 problems; `contracts:check`: 0 problems.
- `yarn generate`, `yarn typecheck`: pass.
- Integration and `yarn verify`: see *Results*.

## Results

- `yarn test:integration:vereino --filter TEST-SV07`:
  - run 1: `Expected: 200 Received: 401` on `updateClubSettings`, because the browser sign-in ends the admin's API token (lesson `sign-in-browser-ends-the-api-token`). Fixed by taking a fresh token from the returned password.
  - run 2: `browserContext.addCookies: Invalid URL`, because the page was still blank. Fixed by opening an app page first.
  - runs 3 and 4: the row filter `'Irena Basenowa'` matched nothing, because the list shows "Basenowa Irena". The page did show "Instruktor". A desktop viewport was also set, since the roles column has priority 2.
  - run 5: `1 passed (2.1m)`.
- `--filter TEST-SV09`: run 1 hit the same blank-page cookie error. After the fix: `1 passed (1.9m)`.
- `--filter TEST-SV04`:
  - run 1: the new switcher check passed, but after the instructor got a ward, the coach session page called `GET /api/activities/calendar/<id>?as=guardian` and got 404. This is existing behaviour of a coach with a ward, not caused by this change. The switcher case moved to the end of the test, after the error assertion.
  - run 2: `1 passed (2.2m)`.
- `yarn verify`:
  - `format:check` flagged 7 files, fixed with `yarn format`.
  - `test` failed in `privacy-notice.test.ts`, whose "no unused `club_core.privacy.*` key" rule did not know the variants. A variant now counts with its base key.
  - The final full run passed all 27 steps.
- `yarn guard`: no blocking findings.

## Open problems / next steps

- A coach with a ward who opens a coached session with `?as=coach` triggers a guardian calendar read that answers 404 (seen in TEST-SV04; pre-existing, not filed yet).
- Phase 3: server-side resolution for messages, error messages, the privacy notice and the public pages.
- Phase 4 waits for Q-SV09 and Q-SV11.

## CI fix run (om-auto-fix-pr, PR #1684)

Trigger: required checks `integration (shard 7/9)` and `integration (shard 9/9)` failed on 9ce178ddf (CI run 49956732829). Worked on a detached HEAD at `origin/feat/issue-1682-every-other-screen-rules` (c6c75b6b4, main already merged in; `origin/main` had not advanced).

Failures, from the job logs:

- `ISSUE-1282` (payments): the order link `/club/o/<token>` went to `/login?redirect=…` instead of `order-form`.
- `TEST-O11` (training): `/library/o/<id>` went to `/login?redirect=…` instead of `training-public-title`.
- `TEST-SV07` (people): "page wider than 320 px by 16 px: div[data-slot="pagination-info"] … `Wyświetlanie 1 do 2 z 2 wyników w 216ms`".

Causes and fixes:

- `useClubVocabularyT` (new in this PR) always read `GET /api/club_core/vocabulary` with the platform `apiCall`. On the two sessionless pages (`OrderFormSection`, `LibraryEntryView`) the 401 sent the visitor to the sign-in page. Fixed three ways: (1) the vocabulary read sends `x-om-unauthorized-redirect: 0` and `x-om-forbidden-redirect: 0` (`VOCABULARY_READ_HEADERS`), (2) `useClubVocabularyT` reads no map inside an enclosing `VocabularyScope` (`useVocabulary(call, enabled)`, `vocabularyLoadEffect(store, enabled)`), (3) `OrderLinkPage` and `PublicLibraryEntry` wrap the shared component in `<VocabularyScope vocabulary={null}>` (base texts).
- The Polish people list at 320 px: the DataTable query time (lesson `datatable-query-time-overflows-320-px`, third occurrence). `PersonsTable` passes `showQueryTime={false}`.

Lessons updated: `optional-session-page-disables-401-redirect`, `datatable-query-time-overflows-320-px`.

Checks after the fix:

- `yarn workspace @vereino/ui test`: 361 pass, 100 % lines/branches/functions.
- `yarn generate`, `yarn typecheck`: pass. `yarn guard`: no blocking findings. `yarn lessons:check`, `yarn format:check`: pass.
- `yarn test:integration:vereino --filter TEST-SV07`: `1 passed (2.4m)`; `--filter ISSUE-1282`: `1 passed (2.2m)`; `--filter TEST-O11`: `1 passed (2.1m)`.
