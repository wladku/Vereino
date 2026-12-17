# Run log: issue #1683, section vocabulary phase 3 (D-065)

- **Goal and trigger:** Cezar run `e6b93058-802b-4b64-9b10-10204a18dc92` (workflow `vereino-issue`, issue labelled `cezar`). Build phase 3 of `.ai/specs/2026-12-16-vereino-section-vocabulary-for-roles.md`: messages (notifications, push, e-mails), the public pages and "All clubs" in the words of the section or club they are about.
- **Spec / issue / branch:** spec above (epic #1649, story #1653); issue #1683; branch `feat/issue-1683-messages-public-page`.
- **Approvals:** Q-SV01…Q-SV08, Q-SV10, Q-SV12 by the `## Default applied` comment on #1649. Q-SV09 and Q-SV11 (phase 4) still open: no migration, nothing of phase 4.

## Steps

1. Duplicate guard: only this run for #1683. Phase 2 (#1682) merged as `938d536a7`. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. `@vereino/core`: `vocabularyT` moved from `@vereino/ui` (re-exported there unchanged) so the server uses the same rule; new `vocabularyFallbackT` for the server's `(key, fallback, params)` translator (`renderLocalized`), whose second argument is never params.
3. `foundation`:
   - `lib/notification-vocabulary.ts` (pure, 100 %): `withVocabularyKeys` (variant title/body keys where the catalogue has them), `withoutVocabulary`, `notificationVocabulary`, and `paramsWithVocabulary` / `splitDispatchVocabulary` (the dispatch stores the vocabulary under `__vocabulary` next to the encrypted params; templates never see it).
   - `services/vocabulary.ts`: `messageVocabulary(container, scope, { sectionId } | { club } | { personId, role })` reads the optional `club_core.vocabulary` and answers null (base words) without it or on failure; `catalogueHas()` from the default-locale dictionary.
   - `createClubNotificationBatch(…, vocabulary)`: the club title split first, then the variant keys (`…titleWithClub__instruction`).
   - `DispatchRequest.vocabulary`; `renderEmail` words the whole message (footer reason too) with `vocabularyFallbackT`; the in-app twin of a dispatch passes it on; `baseTitleKey` strips a vocabulary suffix.
4. Producers: `activities` (cancellation, moved/restored session and series edit, cover requests, coach needed and substitution, unstaffed warning, monthly club summary with the club's words, declaration-link e-mail), `communication` (cancellation, moved-session and announcement e-mails), `payments` (order copy by the campaign's section, charge reminders by the child or the club), `people` (medical reminders by the person's groups), `club_core` (access notices, club words). `web_push` reads the words from the stored notification keys, so a push matches its notification.
5. Public pages: `section.vocabulary` on the public section answer (computed from the section's discipline, no extra query), `PublicClasses` in a `VocabularyScope`; the open-event form answers `vocabulary` (the event's section, else the club's, Q-SV07) and `SignupForm` reads it; the invitation link page uses the club's words after the Q-IL05 lookup narrowed to the link's scope.
6. "All clubs": each club of `all/actions` and `all/calendar` carries `vocabulary`, read by `messageVocabulary` in that club's own request container and scope; the page words each club's rows with it.
7. Tests: TEST-SV06 (`activities/`), TEST-SV07 public page part (`club_core/TEST-SV07-public-page-vocabulary.spec.ts`), TEST-SV10 (`account_links/`).

## Decisions

- **Notifications store the variant key at creation (DD-SV06), centrally in `createClubNotificationBatch`**, so the club title and the words combine in one place and every producer passes only a vocabulary.
- **E-mails carry the vocabulary beside the params, not in each template's schema**: no template changes, one render rule, and the footer reason ("you coach at") follows too. No migration: the params column is already JSON.
- **Push derives its words from the stored keys** instead of a second lookup, so the push and the in-app notice can never disagree.
- **Additive response fields where the map cannot be read** (deviation from DD-SV05): the public section answer, the open-event form and "All clubs". A sessionless page gets 401 from the map, and "All clubs" crosses clubs. Recorded in `BACKWARD_COMPATIBILITY.md` §2 and the spec changelog; flagged for the owner in the PR.
- **Charge reminders:** a reminder about one child uses that child's groups' words; the daily overdue reminder for several children uses the club's.

## Files changed

- `packages/core/src/vocabulary.ts`, tests; `packages/ui/src/i18n/vocabulary.ts`
- `packages/app/src/modules/foundation/{index.ts,lib/club-title.ts,lib/notification-vocabulary.ts,services/{club-title,dispatch,dispatch-worker,email-render,vocabulary}.ts}`, tests
- producers in `activities/services/*`, `communication/commands/threads.ts`, `payments/{commands,services}/*`, `people/services/medical-reminders.ts`, `club_core/services/access-notices.ts`, `web_push/services/outbox.ts`
- public pages: `club_core/{services/public-site.ts,api/public/.../sections/[sectionSlug]/route.ts,components/public/*}`, `open_events/{services/entry-views.ts,api/public/.../form/route.ts,components/public/SignupForm.tsx}`, `people/{services/invitation-links.ts,frontend/club/i/[token]/page.tsx}`
- `account_links/{services/all-clubs.ts,api/shared.ts,components/club/*}`
- integration tests above; `BACKWARD_COMPATIBILITY.md`; spec changelog `2026-12-17-issue-1683-phase-3.md`

## Commands and results

- `yarn workspace @vereino/core test`: 247 pass, 100 % lines/branches/functions.
- `npx jest src/modules/foundation/lib/__tests__/notification-vocabulary.test.ts`: 7 pass, `notification-vocabulary.ts` 100 %.
- `yarn generate`, `yarn typecheck`: pass.
- Integration and `yarn verify`: see *Results*.

## Results

- `yarn test:integration:vereino --filter TEST-SV06`: `1 passed (1.8m)` on the first run.
- `--filter TEST-SV07` (both files):
  - run 1: the people-list file passed; the new public-page file failed with `getByTestId('public-block-classes').getByText(/^(?:Section coach|Trener sekcji)$/) … element(s) not found`. The card reads "Led by: Section coach" in one text node, so the exact match never hit. Switched to a substring match, which also gives the swimming page's negative check some force.
  - run 2: `2 passed (2.2m)`.
- `--filter TEST-SV10`: `1 passed (1.9m)`.
- Unit tests: `@vereino/ui` 361 pass, 100 %; jest over `foundation`, `web_push`, `account_links`, `open_events`, `club_core/lib`, `people/lib`: 1477 pass.
- `yarn verify`:
  - run 1: failed at `lint` with three errors (`no-unnecessary-type-assertion` twice in `use-vocabulary.tsx`, an unused `VocabularyTranslate` import in `ui/src/i18n/vocabulary.ts`), all left by the now-generic `vocabularyT`. Fixed.
  - `yarn verify --from lint`: all 23 steps passed. `yarn typecheck` and `typecheck:packages` re-run after the fix: pass.
- `yarn guard`: no blocking findings.

## Open problems / next steps

- Web push is not exercised by an integration test (no push subscription in the test environment); its words follow the stored notification key, which TEST-SV06 asserts.
- Not wired: server-translated error messages, the stored body of a reschedule thread message, platform page titles.
- Phase 4 waits for Q-SV09 and Q-SV11.
