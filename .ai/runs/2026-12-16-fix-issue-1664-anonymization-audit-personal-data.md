# Run: fix #1664 — anonymisation leaves personal data in the audit log

- **Trigger:** cezar run `c36c20cf` (`om-auto-fix-issue`), issue #1664 labelled `cezar` by the owner, 2026-12-16.
- **Branch:** `fix/issue-1664-anonymization-audit-personal-data`; worktree `.ai/cezar/worktrees/c36c20cf-…`.
- **Spec:** people life-cycle spec (`.ai/specs/implemented/2026-11-14-vereino-people-life-cycle-and-data-entry.md`, REQ-L05, S9.6, V-L03). Bug fix, no spec change.

## Goal

The command bus stores each command's raw input in `action_logs.command_payload.__redoInput` unless `buildLog` returns `replayable: false` or `redoInput`. `people` commands stored names, birth date, PESEL, contact data, notes and the typed last name of an anonymisation there, and anonymisation never touches audit rows.

## Steps

1. Duplicate guard (no other run of #1664), claim (assignee, `in-progress`, 🤖 comment).
2. Read the bus (`@open-mercato/shared/src/lib/commands/command-bus.ts` 434–439, 1064–1068) and the redo route (`audit_logs/api/audit-logs/actions/redo/route.ts`): a handler `redo` replaces `execute(__redoInput)`; `replayable: false` also drops the undo token.
3. `people` fix (commit `07541fded`):
   - `people.persons.update`: `redoInput: { id }` + `redo` that rebuilds the input from `snapshotAfter` (the fields its undo restores).
   - `people.persons.update_self`: `redoInput: {}` + `redo` from `snapshotAfter`.
   - `people.persons.create`: `redoInput: {}` (its redo was already refused: the undone person is soft-deleted, `authorizeReplay` finds none).
   - `replayable: false` (not undoable): `persons.anonymize` (typed last name), `persons.create_account`, `persons.update_account` (e-mail), the four `departure_requests.*` (note, decline reason), `persons.bootstrap_admin` (name, e-mail), `persons.medical.set` (the certificate date, which its own comment already said must stay out of the log).
   - Pure helpers `people/lib/audit-redo.ts` with unit tests (100 %).
   - Integration test `ISSUE-1664-anonymization-audit-personal-data` + fixture `_fixtures/action-log-rows.ts`, which decrypts `action_logs` with the tenant key from the platform KMS (no audit route returns the redo input).
4. Sweep of the other modules (read-only subagent): ~40 non-undoable commands with personal free text, ~20 undoable ones that would need a `redo`. The trivial ones (section A, not undoable) fixed in a worktree subagent; the rest listed on the issue.
5. Third occurrence of the pattern (#1147, #1260, #1664): promoted to an `AGENTS.md` Never rule; lesson `command-input-with-secrets-is-not-replayable` updated.
6. Upstream: `main` already has `ActionLogService.stripForResources` (#12304, 2026-12-12, unreleased); recorded as `.ai/upstream/2026-12-16-audit-rows-keep-erased-subject-data.md` (`fixed-upstream`).

## Decisions

- Redo kept working for the undoable updates by rebuilding the input from `snapshotAfter` instead of `replayable: false` (which would remove undo, issue: "keep undo working").
- Snapshots not touched: they still hold old values (V-L03, accepted residual risk); scrubbing them, and the rows written before this fix, is data deletion → the owner's decision (issue item 4), proposal posted on the issue.
- Consent `note` of `guardianships.update`/`set_consents`/`set_own_consents` (undoable; the note is required for a staff image withdrawal, so a redo without it answers 422) left as is and listed.

## Results

- Sweep fix (worktree subagent, commit `4d005c37a`, merged `--no-ff`): `replayable: false` on the non-undoable commands of activities (absence notices, substitutions, cover open/decline, picture update), communication (threads, messages), facilities (incidents, entry bans, rentals create/transitions, series create, approve/reject, logs), lifts (offers, requests), payments (ledger, refund, cash handovers, bank decisions), training (library report), account_links (merge codes), club_core (access state). Every handler checked non-undoable; no log helper returns null. TEST-R17's comment updated (the staff entry keeps no payload any more).
- Unit: `people/lib/__tests__/audit-redo.test.ts` 7 passed, 100 % coverage of `audit-redo.ts`.
- Integration (local, Testcontainers):
  - `ISSUE-1664`: run 1 failed — the bus stores `{ __redoInput, value: null }` (assertion fixed to the whole envelope); run 2 failed — `403 {"requiredFeatures":["audit_logs.redo_self"]}` (no Vereino role grants redo; the test grants it like TEST-F01); run 3 passed.
  - `TEST-F01` passed (it redoes `people.persons.update`, now through the new `redo`).
  - `TEST-R17` passed.
- `yarn verify`: first run failed at `lint` (unused destructured vars in the new unit test), then at `format:check` (two new files); after the fixes every step passed (`--from lint`, `--from format:check`; generate/typecheck passed in the first run).
- `yarn guard`: no blocking findings (warning: `AGENTS.md` changed — the new Never rule).

## Open problems / next steps

- Owner decision on cleaning existing rows and snapshots (#1664 item 4).
- The undoable commands of the sweep that still store free text (issue comment).
