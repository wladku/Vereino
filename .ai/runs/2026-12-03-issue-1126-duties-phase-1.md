# Run log — issue #1126, volunteer duties phase 1

- **Goal and trigger:** cezar task `96eb5e1c-6b07-4e99-a9f1-f6293020ba4f` (`om-auto-fix-issue`, label `cezar` on #1126):
  implement phase 1 of `.ai/specs/2026-12-02-vereino-volunteer-duty-sign-up.md` — the `duties` module with the club
  switch, duty slots on sessions, one-tap sign-up and withdrawal, privacy and session changes (REQ-VD01…08).
- **Spec / issue / branch:** spec above (phase 1), issue #1126 (epic #1074, story #1079), branch
  `feat/issue-1126-duties-switch-slots-sign-up`.
- **Approvals checked:** new module and its additive migrations pre-approved by the owner in the body of epic #1074
  (2026-12-02); Q-VD06a (`people` contributor list entries) and Q-VD01…03, Q-VD10 defaults applied on #1079
  (2026-12-03, "the owner may override"); Q-VD05 decided by the owner on #1074 (13 months, constant). Q-VD04 (lawyer)
  gates production enablement only.

## Steps

1. Duplicate guard (no other queued/running run of #1126), claim (assignee, `in-progress`, 🤖 comment).
2. Read the spec and the closest module, `lifts` (switch, circle, club jobs, contributors, widgets, isolation).
3. Backend slice: entities + migration, pure rules with unit tests, services, commands, routes, subscribers, club job,
   notices, contributors, role grants, isolation inventory + seed.

## Decisions

- **Contacts reveal logging:** the action log entry `duties.audit.contacts_revealed` (ids only) is written by a command
  before `sharedContacts` is read, like lifts' phone reveal, instead of `auditedRead`: `auditedRead` needs a module log
  table that phase 1's data model does not list, and TEST-VD06 asserts the action log.
- **Extra slot snapshots:** `duties_slots` also stores `activity_id`, `session_start_at` and `session_end_at` (additive,
  in the phase 1 migration): the series subscriber narrows by activity, and a move shifts a slot by the session's start
  offset without trusting event payloads; the same compare makes the reconcile idempotent.
- **Assignment index now:** the partial index on `expires_at` for phase 4 ships in this migration (no later migration).
- **Settings undo:** restores the values; an undo that turns duties off is cleaned up by the daily job (as the spec says).
- **Who reads a session's duties:** staff of the session, or anyone in the group audience (eligible or a minor
  participant), or anyone in the audience of a section-wide slot; others 404 (TEST-VD03).
