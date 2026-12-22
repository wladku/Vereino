# Run: #1873 — an absence-note read logs the session or group, never the notice id (P11)

- **Trigger**: cezar run `a80592a5-ae48-41f6-9e0a-0e66ab174a9d` (workflow `vereino-issue`), skill `om-auto-fix-issue`, 2026-12-22.
- **Issue**: #1873 (bug, priority-high, risk-low; gap analysis round 2, P11; owner decision on #1859: log the group or the session, never the notice id, no migration).
- **Branch**: `fix/issue-1873-absence-read-log-group`.
- **Spec**: `.ai/specs/implemented/2026-12-09-vereino-absence-and-injury-notices.md` (DD-AN06); changelog file `2026-12-22-issue-1873-note-read-reference.md`.

## Goal

A staff read of an absence note without a session wrote the notice's own id into `activities_contact_access_log.occurrence_id` (`occurrenceId ?? row.occurrenceId ?? row.id`), so a person's data export listed a read "in a session" that does not exist.

## Scope

The issue body also quotes P12 (panels unlocking before the refresh); that landed in #1867/#1869 and the issue's "Done when" names P11 only, so this run fixes P11 only.

## Steps and decisions

1. Duplicate guard: no other queued or running run for #1873. Claimed the issue (assignee, `in-progress`, `🤖` comment naming this run).
2. Pure chooser `noteReadReference` (`activities/lib/absence-notices.ts`): the session the read came from, else the notice's session, else the group whose grant let the reader in (the target `pickNoticeTarget` picked), else the first (sorted) of the person's groups in the notice's range, then of any time. Returns `{ occurrenceId, groupId: null }` or `{ occurrenceId: null, groupId }`, which satisfies the #1821 check `activities_contact_access_log_session_or_group`.
3. `noticeActingRole` now delegates to a private `noticeAccess` that also returns the picked target and the window's groups, so `readAbsenceNotice` reuses the one target lookup.
4. Edge: a staff reader (club administrator) of a notice of a person who was never a participant of any group has no true reference. The read is then not run: `note` answers null (the read never runs without its log row; the notice id is never logged). No migration, as the owner decided.
5. The data export already maps `groupId` of a log row (#1821), so no export change.
6. Lesson `audit-reference-names-a-record-of-its-kind`.

## Files changed

- `packages/app/src/modules/activities/lib/absence-notices.ts` — `noteReadReference`, `NoteReadReference`.
- `packages/app/src/modules/activities/lib/__tests__/absence-notices.test.ts` — three cases.
- `packages/app/src/modules/activities/services/absence-notices.ts` — `noticeAccess`, `ALL_TIME`, `readAbsenceNotice` logs the chosen reference.
- `packages/app/.ai/qa/tests/activities/TEST-AN11-notice-grants.spec.ts` — asserts `occurrence_id`/`group_id` of the session read and of a new read without a session (group Żaki).
- `.ai/specs/changelog/2026-12-09-vereino-absence-and-injury-notices/2026-12-22-issue-1873-note-read-reference.md`, `.ai/lessons/audit-reference-names-a-record-of-its-kind.md`, this log.

## Commands and results

- `yarn workspace @vereino/app jest src/modules/activities/lib/__tests__/absence-notices.test.ts` — 18 passed.
- `yarn typecheck` — first run failed on `noticeAccess` (`Promise<ActingRole>` not assignable: `assertInScope` is async); fixed with `await`; clean after.
- `yarn test:integration:vereino --filter TEST-AN11` — 1 passed (2.1 min).
- `yarn verify` — all 28 steps passed.

## Open problems / next steps

None.
