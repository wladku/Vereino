# Run: issue #1801 — blocked on a migration approval

- **Goal / trigger:** cezar `vereino-issue` run `ad49d96c` for #1801 (coach group page: guardian contacts from the roster), label event 2026-12-20T06:45Z.
- **Spec / issue / branch:** club management spec `.ai/specs/2026-10-20-vereino-club-management.md` (REQ-037, DD-39, TEST-052); #1801; `feat/issue-1801-coach-group-guardian-contacts` (local only).

## Steps
1. Duplicate guard: no other queued or running run for #1801.
2. Read #1801 (owner-filed enhancement): a "Guardians' contacts" action on the coach's group page reusing `activities/services/guardian-contacts.ts` (coach of the group only, consenting guardians with an account, every read logged); open question on the section coordinator, recommended default no.
3. Checked the service and the audit seam: every read commits an `activities_contact_access_log` row through `auditedRead` before the values are read, and that table's `occurrence_id` is `uuid NOT NULL` (`ContactAccessLog`, index `(organization_id, occurrence_id, created_at)`). A read from the group page has no session.

## Decision
Stopped before claiming: a correct group-level read needs a migration (nullable `occurrence_id`, new `group_id`, a one-of check, an index) and a new route `GET /api/activities/groups/{id}/guardian-contacts`. Migrations and new public contracts are Ask First, and neither the issue, the spec nor an owner comment records the approval. Rejected workarounds: storing the group id in `occurrence_id` (a false audit record that `activities contact-access-log --occurrence` misreads) and reading through the group's next session (a different set of children, nothing for a group without sessions). Posted the proposed design on the issue (comment 7882438363). No claim, no labels, no code.

## Next steps
Once the owner approves the migration on #1801 and re-adds `cezar`, implement the five points of that comment (migration, route with TEST-052-style integration test and isolation probes, CLI `--group`, spec and `BACKWARD_COMPATIBILITY.md` rows plus a spec changelog file, the group-page action with its empty state).
