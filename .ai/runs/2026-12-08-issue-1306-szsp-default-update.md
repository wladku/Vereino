# Run: #1306 — SZSP dictionary "Update to the new default" with preview and confirmation

- **Trigger:** cezar task `93801a84` (workflow `vereino-issue`, skill `om-auto-fix-issue`), issue labelled `cezar` by the owner.
- **Issue / spec:** #1306 (E35, J-SZ06 step 4, follow-up of #1245 and #1029); `.ai/specs/2026-12-02-vereino-szsp-copy-view-and-reminders.md` REQ-SZ12.
- **Branch:** `feat/issue-1306-szsp-dictionary-update-preview`.

## Steps

1. Duplicate guard: only this run for #1306. Issue opened by the owner; no Ask First item (no migration, dependency, new module or contract change of another module — stated in the issue). Claimed (assignee, `in-progress`, claim comment).
2. `lib/szsp-dictionary.ts`: `SZSP_DEFAULT_HISTORY` (the `2026-12-02-provisional` entries from #1029's git history, then the current default), the pure `szspDefaultUpdatePlan` (added / changed / removed / kept) and `szspDefaultUpdateOffered`. Unit tests in `lib/__tests__/szsp-dictionary.test.ts` (100 % line, branch, function).
3. `services/szsp-dictionary.ts`: `szspUsedCodes` (live series and sessions storing a code as type or subtype, cancelled and past included), `szspDictionaryFingerprint` (sha256 of row ids and `updatedAt`), `szspDefaultUpdate` / `readSzspDefaultUpdate`.
4. `commands/szsp-dictionary.ts`: `activities.szsp_event_types.update_default` — `authorizeScoped` with `club_admin` on the club-wide target, rows locked `FOR UPDATE`, plan recomputed in the transaction, 409 `szsp_default_update_stale` on another version or fingerprint, 409 `szsp_default_update_none` when nothing is offered; inserts, field rewrites (active state kept) and soft deletes; one action-log entry (`activities.szsp_dictionary`, before and after). Not undoable (out of scope per the issue).
5. Route `GET, POST /api/activities/szsp/event-types/default-update` (per-method metadata and OpenAPI; GET checks the `club_admin` grant with `assertInScope`). Inventory probes in `_fixtures/isolation/inventory/activities.json` (GET read; POST exempt with reason).
6. Widget: hint + "Update to the new default" button, confirmation dialog with the four groups (loading, error with retry, nothing-to-do, 409 reload), list marks "Not in the current default" (warning) and "Your change kept" (info). en/pl catalogs.
7. TEST-SZ10 with a QA probe (`_fixtures/szsp-dictionary-probe/probe.mjs`) that puts a club's rows back to the first default (no route deletes entries).
8. Spec: REQ-SZ12, J-SZ06 step 4, API rows, test table (TEST-SZ10 row, TEST-SZ08/09 notes), traceability, SZ-AC-10; changelog file `2026-12-08-issue-1306-default-update-preview.md`. Status line unchanged.

## Decisions

- `isActive` is the club's switch, not part of an entry's definition: a deactivated default entry still counts as unchanged, and a rename keeps its active state.
- A dropped type that keeps subtypes the update does not remove is kept (`hasSubtypes`), so no subtype is orphaned.
- "Your change kept" also covers club-edited entries whose code is in the current default (e.g. `mecz` → "Mecz (PZPN)"); they are listed in the kept group and marked in the list.
- Soft-deleted series and sessions do not count as usage.
- The fingerprint is a sha256 over the rows' ids and `updatedAt` (a checksum, not a secret).

## Commands and results

- `npx jest src/modules/activities/lib/__tests__/szsp-dictionary.test.ts --coverage`: 33 passed, `szsp-dictionary.ts` 100 % in every column.
- `yarn generate`: ok. `yarn typecheck`: ok. ESLint on changed files: no errors (two pre-existing warnings in `szspKindDefault`).
- `yarn test:integration:vereino --filter TEST-SZ10`: 1 passed (1.6 min).
- TEST-SZ04, ISSUE-628 and `yarn verify`: see the PR body.

## Open problems / next steps

- None blocking. Follow-ups already out of scope in the issue: a general "delete an entry" route (TEST-SZ09), the real SZSP subtypes and billable flags (Q-SZ01 rest).
