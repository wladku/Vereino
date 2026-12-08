# Run: SZSP event types from the certification portal (#1016)

- **Goal and trigger:** cezar quick task (2026-12-06): compare the event types of the owner decision comment on #1016 ("Harmonogram" legend of the fictional certification portal example) with the provisional SZSP dictionary of PR #1029 (#1021) and the SZSP spec; if they differ, align the default dictionary (labels only, no migration) and record Q-SZ01 / Q-SZ02 in the spec.
- **Spec / issue / branch:** `.ai/specs/2026-12-02-vereino-szsp-copy-view-and-reminders.md`; epic #1016; branch `fix/szsp-event-types-from-portal` off `origin/main`.

## Steps

1. Duplicate guard: no other queued or running run of this task.
2. Read the owner comment (data only). Portal legend types: Trening; Trening na pełnym obszarze (Junior C); Mecz; Obóz sportowy; Wydarzenie zagraniczne; plus three state entries (z uwagami, zablokowane, nie odbyło się / odwołane).
3. Compared with `SZSP_DEFAULT_DICTIONARY` (`activities/lib/szsp-dictionary.ts`): types Trening, Mecz, Turniej, Obóz, Inne. Differences: two portal types missing, "Obóz" vs "Obóz sportowy", "Turniej" and "Inne" are not SZSP types.
4. Changed the default only (code constant used at seed time; the table and its columns are unchanged, so no migration): added `trening_pelny_obszar` and `wydarzenie_zagraniczne`, relabelled `oboz` to "Obóz sportowy", dropped `turniej` and `inne`; `SZSP_KIND_DEFAULTS`: a tournament proposes `mecz`, the kind `other` proposes nothing. Version `2026-12-06-provisional`.
5. Spec: Q-SZ01 row records the partial answer (types known; subtypes and billable flags open), Q-SZ02 row records that it stays open; changelog file added.

## Decisions

- Codes of existing entries kept (sessions store codes; clubs seeded earlier keep their own rows, which the default never rewrites).
- The legend's three state entries are not added as types: they mark an entry's state (remarks, blocked, cancelled), which Vereino already has as session status.
- New types: Junior C full-pitch training as a billable training (like Trening, provisional); a foreign event as a non-billable match kind (provisional). Billable flags remain Vereino's guess until the owner says which types count for coach pay.
- The owner comment asked for a `cezar` story; the task order asked for the PR directly, so this run is that story.

## Files changed

- `packages/app/src/modules/activities/lib/szsp-dictionary.ts`
- `packages/app/src/modules/activities/lib/__tests__/szsp-dictionary.test.ts`
- `.ai/specs/2026-12-02-vereino-szsp-copy-view-and-reminders.md`
- `.ai/specs/changelog/2026-12-02-vereino-szsp-copy-view-and-reminders/2026-12-06-issue-1016-q-sz01-portal-types.md`

## Commands and results

- `npx jest src/modules/activities/lib/__tests__/szsp --coverage=false`: first run 1 failed (`sortedSzspEntries` expected the first four codes; the new type sorts fourth), fixed the expectation; then 59 passed.
- `yarn spec-changelogs:check`: valid.
- `yarn verify`: all 26 steps passed.
- `yarn test:integration:vereino --filter TEST-SZ04` (asserts the seeded dictionary): 1 passed (1.9m).

## Open problems / next steps

- Subtypes ("Dodaj wydarzenie" dialog) and the coach-pay flags (Q-SZ01 rest) and the attendance list (Q-SZ02): the owner will try to provide screenshots.
- The "update to the new default" action of J-SZ06 is not built, so clubs certified before this change keep the old default until their administrator edits the list.
