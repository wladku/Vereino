# Run: #1697 — E49-S02, participation declarations phase 1 (D-066)

- **Trigger:** Cezar run `982ff0b3-fa78-41b6-85cc-11856d409273` (workflow `vereino-issue`, `om-auto-fix-issue`), issue labelled `cezar` on 2026-12-17.
- **Issue:** https://github.com/wladku/Vereino/issues/1697 — epic #1650, decision D-066.
- **Spec:** `.ai/specs/implemented/2026-12-16-vereino-participation-declarations.md` → Phase 1.
- **Branch:** `feat/issue-1697-publish-confirm-see-missing-print`.

## Goal

1. Record the owner decision of 2026-12-17 on #1650 in the spec (status *Ready for implementation*, answers, Q-PD15 approved, the Q-PD01 print addition).
2. Build phase 1 of the new module `club_documents`.

## Steps

1. Duplicate guard: no other queued or running run for #1697. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Approval check: Q-PD15 (new module, migration, contracts) approved by the owner on #1650 (comment of 2026-12-17T07:17Z, `OWNER`).
3. Spec commit: status, answers, REQ-PD14 (printable document version), AC-PD12, TEST-PD06 extended.
4. Backend slice (one commit): module `club_documents` registered in `src/modules.ts` and `vereino-modules.json`; entities and one additive migration (`yarn db:generate` with an empty seed snapshot, reviewed; never applied to a real database); encryption map; error codes; `lib/` rules with unit tests (100 % lines, branches, functions); commands create, update, publish, archive, restore, confirm; 13 routes with `metadata` and `openApi`; reminder at publish (subscriber, e-mail template, in-app type, `web_push` allow-list entry `documentReminder`); people contributors (export, departure, erasure); club tables list; features `club_documents.confirm` (member) and `.manage` (club admin) in `@vereino/core` `roleCatalogue`; isolation inventory and seed.
5. Two child tasks in parallel (cezar, disjoint scopes): `e1859a05` panel pages (list, editor, publish dialog, archive/restore, versions with print links, status table); `55e03648` member pages (`/club/documents`, read and confirm, Today card, the new spot `vereino:club:ward:sections` with a Documents widget on it and on the profile, confirmation and version print pages). Both reviewed and merged with `--no-ff`; the i18n catalogs merged by union (no key clashes).
6. Integration tests written by the root: TEST-PD01 (API and panel), PD02, PD03, PD04, PD06, PD08, PD10, PD14, PD15; TEST-PD09 is `ISSUE-628` run with `VEREINO_ISOLATION_MODULES=club_documents`. `TEST-N01` lists the new Club menu item.
7. The id-before-flush bug (found by the first PD01 run and by both children): `AppendOnlyEntityBase` ids come from `gen_random_uuid()` at the insert, so publish stored a NULL current version and confirm answered no id. Fixed with `id: randomUUID()`; the recurring lesson became an AGENTS.md Never rule.

## Decisions

- The treasurer's and coordinator's print (REQ-PD14) goes to phase 2 with the phone; phase 1 builds the administrator's print (owner: "phase 1 (the print page) for the administrator and phase 2 (the phone) for the coordinator"). The version print route stays on `club_documents.manage` in phase 1 and adds the `treasurer` and `coordinator` grants in phase 2, so no feature id beyond the four approved is needed.

- Every document write is `replayable: false` (the input carries club text an administrator may have mistyped); undo works from the snapshots, which keep the draft text (club text, not personal data).
- The guardianship id of a confirmation is stored null: `people.personDirectory.activeGuardians` returns person ids only, and the spec allows null; adding a guardianship read to `people` was out of scope.
- Member pages (child `55e03648`): the Today card renders nothing while loading (ISSUE-493 counts tiles); the profile widget hides when nothing applies to the member; the version print page requires `club_documents.manage` like its route in phase 1; Polish confirmed line "Potwierdzone {date}, potwierdził(a): {name}" (no accusative after "przez"). Its browser check: a throwaway Playwright spec at 375 px pl and en (agent-browser is not installed on this server), axe 0 serious on 8 pages.
- Panel pages (child `e1859a05`): publishing clears the draft (spec), so the editor offers "Start from the text of version N"; Publish stays disabled while the saved draft is empty or the form has unsaved changes. Its browser check: a throwaway Playwright spec as the club administrator, Polish at 375 px.
- Reminder at publish runs in a subscriber after the commit (spec), in its own transaction, with the 3-day key window; it is idempotent per key.

## Commands and results

- `yarn jest src/modules/club_documents --coverage` — 38 passed, `lib/` 100 % lines, branches, functions.
- `npx tsc --noEmit -p tsconfig.json` (app) and `-p .ai/qa/tests/tsconfig.json` — clean; eslint on the module — clean.
- `yarn route-isolation:check` — 431 routes, 883 probes, 0 problems; `contracts:check`, `di-commands:check`, `glossary:check`, `spec-questions:check`, `spec-changelogs:check` — 0 problems.
- `yarn test:integration:vereino --filter TEST-PD01` (first run): failed — `currentVersionId: null` after publish (the id-before-flush bug); after the fix: passed.
- `--filter TEST-PD03`, `TEST-PD04`, `TEST-PD15`, `TEST-PD14`: passed. `ISSUE-628` with `VEREINO_ISOLATION_MODULES=club_documents`: passed.
- `TEST-PD08` first run: 422 `declaration_kind_absence_only` (the training only takes absence reports; the test now declares `no`): passed. `TEST-PD02`, `TEST-PD06`: passed.
- `TEST-PD10`: failed twice on test setup (a guardian who is the only guardian of other wards cannot leave; an open account and an active guardianship block anonymisation); the test now erases the second guardian G3 after ending the guardianship and closing the account.

- Final rebuild with both children merged: `TEST-PD10`, `TEST-PD01` (API and panel), `TEST-N01`, `ISSUE-628` (club_documents), `ISSUE-483` (Today without refusals): passed (TEST-PD01 panel and TEST-N01 needed test fixes first: the preview counts the confirmers, the ended API token after the browser sign-in, the new Club menu item in both lists of TEST-N01).
- `yarn verify`: failed at `lint` (a `Number()` in TEST-PD06; earlier also the local Playwright HTML report under the ignored `test-results/`, removed), then at `test` (`club-title-catalogs`: the notification title needs its `titleWithClub` variant; and the `@vereino/core` role test lists the new member feature); after the fixes `yarn verify --from lint` and `--from test`: every step passed, build included.
- `yarn guard`: no blocking findings (warning: `AGENTS.md` changed — the new Never rule).

## Open problems

- Production enablement waits for the lawyer's answers L1, L3, L4 (Q-PD01, Q-PD02, Q-PD11), as the spec says.

## Next steps

- Phase 2 (E49-S03) and phase 3 (E49-S04).
