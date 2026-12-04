# Run log — issue #1127, volunteer duties phase 2

- **Goal and trigger:** cezar task `24635e5c-87c3-4eeb-8885-a6c1899abf2b` (`om-auto-fix-issue`, label `cezar` on #1127):
  implement phase 2 of `.ai/specs/2026-12-02-vereino-volunteer-duty-sign-up.md` — duty templates per section applied
  to a session in one step, the member page `/club/duties` and the Today tile (REQ-VD09, REQ-VD10).
- **Spec / issue / branch:** spec above (phase 2), issue #1127 (epic #1074, story #1079), branch
  `feat/issue-1127-duty-templates-club-duties`, **stacked on** `feat/issue-1126-duties-switch-slots-sign-up` (PR
  #1135, phase 1, open and unreviewed when this run built on it).
- **Approvals checked:** module `duties` and its additive migrations pre-approved by the owner on #1074 (2026-12-02); no
  new dependency, no sessionless route, no money flow. Q-VD04 (lawyer) gates production enablement only.

## Steps

1. Duplicate guard: no earlier queued/running run of #1127. Phase 1 (#1126) was still being built by cezar task
   `96eb5e1c…`, so the run first stopped without claiming (comment on #1127) and watched `main` for two hours.
2. Phase 1 opened PR #1135 (16:26Z) but stayed unreviewed; on the user's instruction to continue autonomously the run
   claimed #1127 and branched from #1135's head `3f0c7db9` (stacked PR, merges only after #1135).
3. Pure rules with unit tests (`lib/templates.ts`: item windows, expansion naming the first bad item, name key, items
   text; `lib/my-duties.ts`: the caller's reach and per-date eligibility, paging) — 100 % coverage.
4. Data: `DutyTemplate` (`duties_templates`), club table list, encryption map entry; migration
   `Migration20261203172440_duties` generated offline with `yarn db:generate` (snapshot present), reviewed, second run
   reports no changes.
5. Commands `duties.templates.create|update|delete`, `duties.slots.apply_template`; services `templates.ts`, `my.ts`;
   routes `GET|POST /api/duties/templates`, `PUT|DELETE /api/duties/templates/{id}`,
   `POST /api/duties/occurrences/{id}/apply-template`, `GET /api/duties/my`.
6. UI: **From a template** sheet in S-D1, S-D3 `/club/duties/templates`, M-D2 `/club/duties` (member frame), M-D3 Today
   tile on `vereino:club:today:sections`; en/pl catalogs.
7. Isolation inventory + seed for the new routes; TEST-VD09 (API) and TEST-VD10 (browser, 375 px, en/pl, light/dark).

## Decisions

- **Stacked on the unmerged phase 1:** the user asked to continue without waiting; the PR says it merges after #1135
  and its diff against `main` includes phase 1 until then.
- **Template items as encrypted text:** the spec asks for `jsonb` and encryption; the encryption map encrypts text
  columns, so `items` is the encrypted JSON text of the items (as `club_core` place contacts), validated by zod on every
  write.
- **Unique name:** a `name_key` column (trimmed, spaces collapsed, lower case) under a partial unique index among live
  rows; the command checks first (409 `duties_template_name_taken`) and the write transaction maps the index violation
  to the same code.
- **Who reads templates:** `?occurrenceId=` for the staff of that session (the sheet), `?sectionId=` for its coordinators
  and the coaches of its groups, no filter for the sections the caller coordinates; a section the caller may not use
  answers 404 (`duties_template_not_found`), so another club's id reads like an unknown one.
- **Apply refusals name the item:** `duties_template_window_invalid` (400) and `duties_template_item_started` (409) carry
  `item`, and nothing is created.
- **`/api/duties/my`:** the caller and their wards (the `guardian` grant ids) → `membershipsOf` over 30 club days →
  groups and sections; slots selected by audience and checked per session date in memory; `summary=today` answers
  `{ next, openCount }`.
- **No member-bar entry:** the member navigation (`@vereino/ui` `memberNav`) shows entries by feature only; with
  `duties.use` on every member role it would show "Duties" at every club, while the spec wants it only with duties on.
  Showing the switch needs `dutiesEnabled` in `people`'s profile (another module's contract), so the entry points are
  the Today tile, the session page and the page metadata; suggested as a follow-up.

## Files changed

`packages/app/src/modules/duties/**` (entity, migration + snapshot, validators, error codes, encryption, club tables,
commands, services, routes, components, pages, widget, i18n, unit tests), `packages/app/.ai/qa/tests/_fixtures/duties.ts`,
`_fixtures/isolation/inventory/duties.json`, `_fixtures/isolation/seed-duties.ts`, `duties/TEST-VD09-templates.spec.ts`,
`duties/TEST-VD10-my-duties-ui.spec.ts`, the spec changelog file and this log.

## Commands and results

- `jest src/modules/duties/lib --coverage`: 50 tests passed, 100 % lines/branches/functions for the duties lib.
- `yarn generate`, `yarn typecheck`, `yarn typecheck:qa`: pass. `yarn db:generate`: one migration, then "no changes".
- `yarn route-isolation:check`: 336 routes, 744 probes, 0 problems. `yarn qa-texts:check`: 0 problems.
- `yarn test:integration:vereino --filter <ID>` (local Testcontainers, one id per run):
  - TEST-VD09 first run failed in the test's own setup — `POST /api/activities/activities` 409
    `occurrence_coach_conflict` ("The coach already leads another session at this time.") for the second section's
    match; the steps before it (create, duplicate name, edit, stale version, apply, independent copies) had passed. The
    match now uses the other coach and the next day; then passed (1 test, 1.4 min).
  - TEST-VD10 first run failed: `getByTestId('duties-my-live')` stayed `""` — the screenshot showed "Masz już dyżur w
    tym czasie": the open slot overlapped the guardian's own duty and `duties_overlap` correctly refused it. The test
    now places that slot after the match; then passed (1 test, 1.6 min; 375 px, en/pl, light/dark, axe-clean).
  - TEST-VD09 with the added browser spec (`TEST-VD09-templates-ui.spec.ts`): 2 passed (1.7 min).
  - Regression: TEST-VD04 (2 passed; the staff section it drives changed), ISSUE-628 (cross-club isolation with the new
    probes, 1 passed), ISSUE-483 (no refused call on Today with the new tile, 1 passed).
- `eslint` on the duties files: two `no-unnecessary-type-assertion` errors and four warnings in the new files fixed.
- `yarn verify` first run: `test` failed — `eligibility-export.test.ts` pinned the phase 1 club tables
  (`Expected … Received + "duties_templates"`); the expectation now lists the new table, `yarn verify --from test`
  passed, then a full run: all 25 steps passed. `yarn guard`: no blocking findings.

## Open problems

- The PR is stacked on #1135 (phase 1): it merges only after #1135; the merge train retargets it to `main` then
  (SDLC.md *Stacked PRs*). A change requested on #1135 may need a follow-up merge here.
- No "Duties" entry in the member bar (see Decisions); suggested follow-up: `dutiesEnabled` in `people`'s member profile
  (as `liftsEnabled`) and a More destination for `/club/duties`.

## Next steps

Review of this PR after #1135; phase 3 (#1128, E36-S04) builds on both.
