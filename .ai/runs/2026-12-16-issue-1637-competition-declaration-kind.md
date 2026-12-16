# Run: issue #1637 — club settings choose the declaration kind of a competition

- **Trigger:** cezar `vereino-issue` run (om-auto-fix-issue), 2026-12-16, issue labelled `cezar`; owner approved the build on #1637 (2026-12-16).
- **Spec:** `.ai/specs/2026-12-11-vereino-any-discipline.md` (REQ-AD07, AC-AD05; Q-AD11 approved the additive `competition` value).
- **Branch:** `feat/issue-1637-club-settings-declaration-kind`.

## Steps

1. Duplicate guard: no other queued or running run for 1637. Claimed the issue (assignee, `in-progress`, `🤖` claim comment naming this run).
2. `club_core/lib/settings.ts`: `ACTIVITY_TYPES` gains `competition` (in the order of `activities`' types), `DEFAULT_DECLARATION_KINDS.competition = 'confirm'`, the strict `declarationKindsPatchSchema` takes a `competition` key. The settings form builds its rows from `ACTIVITY_TYPES`, so it shows the new row; en/pl label `club_core.settings.activityType.competition` ("Competition" / "Zawody").
3. Readers in `activities` (`commands/attendance.ts`, `commands/occurrences.ts`, `services/calendar.ts`, `attendance-list.ts`, `declaration-links.ts`, `declaration-share.ts`, `occurrence-facts.ts`) already index `settings.declarationKinds[type] ?? 'confirm'`; with the key present in the resolved settings they apply the club's choice without a code change.
4. Unit tests (`settings.test.ts`): defaults include `competition`; the patch schema accepts it; a stored subset without it resolves to `confirm` with no invalid key, and a patch sets it.
5. TEST-AD08 extended: the admin reads `competition: confirm`, the guardian's calendar entry reads `confirm`; after `PUT declarationKinds.competition = absence_only` the settings read it (other kinds unchanged), the calendar entry and the instructor's attendance list read `absence_only`, and a guardian's "yes" is refused with 422 `declaration_kind_absence_only`.
6. `BACKWARD_COMPATIBILITY.md` §2 additive entry; spec changelog file.

## Decisions

- No migration: settings are JSON and a missing key resolves to the default. The entity's `defaultRaw` of `declaration_kinds` is left unchanged (changing it would need a migration and adds nothing: new rows are written from the resolved values).
- Facilities club-event booking (`places-client.ts` `EVENT_TYPES = ['tournament', 'other']`) is not changed: offering `competition` there means filtering the type radio per chosen group's discipline (and resetting the chosen type when the group changes), a separate facilities UI change with its own browser test. Recorded in the PR and the spec changelog as a follow-up.
- Spec close-out (status `Implemented`, move to `implemented/`) is not done here: it waits for the owner's confirmation of the J-AD01…J-AD04 browser checks, as the issue says.

## Commands and results

- `npx jest src/modules/club_core/lib/__tests__/settings.test.ts`: 20 passed.
- `yarn generate` then `yarn typecheck`: clean.
- `yarn test:integration:vereino --filter TEST-AD08`: 1 passed (2.1 min).
- `yarn verify`: all 27 steps passed.
- `yarn guard`: no blocking findings.

## Open problems / next steps

- Follow-up: facilities club-event booking offers `competition` where the group's discipline template lists it.
- Spec close-out after the owner confirms J-AD01…J-AD04.
