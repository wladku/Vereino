# Run: delete an unused SZSP dictionary entry (#1639)

- **Trigger:** cezar run `21f48172-72e6-47a7-ad67-9ae8bfae9027` (workflow `vereino-issue`, event `issue.labeled` with `cezar`), skill `om-auto-fix-issue`.
- **Issue:** #1639 (E35, epic #1016) — REQ-SZ12, SZ-AC-10 of `.ai/specs/2026-12-02-vereino-szsp-copy-view-and-reminders.md`.
- **Approval:** owner comment on #1639 (2026-12-16): build the delete as the spec says and correct the phase 2 changelog line. No migration (the table of #1021 already exists), no new dependency, no new module.
- **Branch:** `feat/issue-1639-delete-unused-szsp-entry`.

## Steps

1. Duplicate guard: no other queued or running run for #1639. Claimed the issue (assignee, `in-progress`, `🤖` claim comment naming this run).
2. Read the existing dictionary command (`commands/szsp-dictionary.ts`), the `PUT` route, the settings widget, `szspUsedCodes` and TEST-SZ04.
3. Pure check `isSzspCodeInUse` in `lib/szsp-dictionary.ts` (usage by series/sessions, or a subtype under the type) with unit tests.
4. Command `activities.szsp_event_types.delete`: `authorizeScoped` with the `club_admin` grant and the `updatedAt` lock, the in-use check (409 `szsp_code_in_use`), a hard delete (`em.remove`), action log with the snapshot before; undo re-creates the entry with its id after the create checks (duplicate code, parent type gone).
5. `DELETE /api/activities/szsp/event-types/{id}` with `metadata` and `openApi`; the version from the body, the `updatedAt` query parameter or the platform lock header.
6. Error code `szsp_code_in_use` (409), en/pl texts, the settings widget's Delete button with a confirmation dialog and the 409 shown at the row (`role="alert"`, `aria-describedby` on the button).
7. Isolation probe for `DELETE` (club B entry → 404) in `_fixtures/isolation/inventory/activities.json`.
8. TEST-SZ04 extended: coach 403, no version 400, stale 409, delete 200, gone from the list, second delete 404, action-log entry undone (entry back with its id), type with subtypes 409, code a series stores 409, code only a session stores 409; browser: delete of a used entry shows the 409 at its row, delete of the unused one cancelled then confirmed.
9. Spec: API table row names the code's path and command id; changelog file `2026-12-16-issue-1639-delete-unused-entry.md`; the phase 2 changelog line corrected as the owner asked.

## Decisions

- **Command id `activities.szsp_event_types.delete`** instead of the spec table's `activities.szsp.dictionary.delete`, and the path `event-types/{id}` instead of `dictionary/{id}`: the built create, update and default-update already use these names (#1021, #1306); the spec row now says so.
- **Hard delete** (`em.remove`), as the spec and the owner decision say, not a `deleted_at` soft delete. The undo re-creates the row with the same id, so a redo (replayed `execute`) finds it again.
- **Usage** reuses `szspUsedCodes` (the count #1306 uses: live series and sessions, cancelled and past sessions included).
- Deleting the last entry of a club leaves it unseeded, so it reads the provisional default again (the existing rule for a club with no rows); not refused, since the spec does not ask for it.

## Files changed

- `packages/app/src/modules/activities/lib/szsp-dictionary.ts`, `lib/__tests__/szsp-dictionary.test.ts`
- `packages/app/src/modules/activities/commands/szsp-dictionary.ts`
- `packages/app/src/modules/activities/api/szsp/event-types/[id]/route.ts`
- `packages/app/src/modules/activities/data/validators.ts`, `lib/error-codes.ts`, `i18n/en.json`, `i18n/pl.json`
- `packages/app/src/modules/activities/widgets/injection/szsp-dictionary/widget.client.tsx`
- `packages/app/.ai/qa/tests/_fixtures/isolation/inventory/activities.json`, `_fixtures/szsp.ts`, `activities/TEST-SZ04-szsp-event-type.spec.ts`
- `.ai/specs/2026-12-02-vereino-szsp-copy-view-and-reminders.md`, `.ai/specs/changelog/2026-12-02-vereino-szsp-copy-view-and-reminders/{2026-12-02-issue-1021-phase-2.md,2026-12-16-issue-1639-delete-unused-entry.md}`

## Commands and results

- `npx jest src/modules/activities/lib/__tests__/szsp-dictionary.test.ts` — 41 passed.
- `yarn generate` — ok; `yarn typecheck` — ok; `yarn format` — 2 files reformatted.
- `yarn test:integration:vereino --filter TEST-SZ04` — 1 passed (2.3 m).
- `yarn verify` — first run failed at `lint`: `commands/szsp-dictionary.ts 254:16 error This assertion is unnecessary since it does not change the type of the expression @typescript-eslint/no-unnecessary-type-assertion`; fixed (dropped the cast), `yarn verify --from lint` — all steps passed (generate, typecheck, typecheck:packages, typecheck:qa passed in the first run).
- `yarn test:integration:vereino --filter ISSUE-628` (new `DELETE` probe) — 1 passed (4.3 m).
- `yarn guard` — no blocking findings.
- Note: a first `yarn verify` log under the shared `$HOME/tmp` was removed by another session mid-run; logs now go to the private `$TMPDIR`.

## Open problems / next steps

- None. Review and merge through the merge train.
