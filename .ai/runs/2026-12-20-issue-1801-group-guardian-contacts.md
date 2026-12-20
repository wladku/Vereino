# Run: issue #1801 — guardian contacts from the coach's group page

- **Goal / trigger:** cezar `vereino-issue` run `7ae12c63` for #1801, after the earlier run `ad49d96c` stopped on the migration approval (`.ai/runs/2026-12-20-issue-1801-blocked-on-migration-approval.md`). Cezar applied the recommended defaults on the issue on 2026-12-20 (owner rule of 2026-11-26): the migration, the new route and "a coach of the group only" are approved; the PR carries `needs-qa`.
- **Spec / issue / branch:** club management spec `.ai/specs/2026-10-20-vereino-club-management.md` (REQ-037, DD-39, TEST-052); #1801; `feat/issue-1801-group-guardian-contacts` (the name `feat/issue-1801-coach-group-guardian-contacts` is still checked out in the earlier run's worktree, which this run does not touch).

## Steps

1. Duplicate guard: the only other run for #1801 (`ad49d96c`) is `done`. Claimed the issue (assignee, `in-progress`, `🤖` claim comment).
2. Migration `Migration20261220110246_activities`: `activities_contact_access_log.group_id uuid null`, `occurrence_id` nullable, check `activities_contact_access_log_session_or_group` (exactly one set), index `(organization_id, group_id, created_at)`. Generated offline with `yarn db:generate` (the snapshot diff is only the schema change), rewritten in the house style with a rollback note.
3. `services/guardian-contacts.ts`: the shared part (guardians, consents, the audited read, the wards) moved into `readContactsOf`; the session read is unchanged in behaviour; the new `readGroupGuardianContacts` checks `coach` only on the group (no `self` branch, no coordinator, no administrator) and reads the group's participants today. The log row names the group.
4. Route `GET /api/activities/groups/{id}/guardian-contacts` (`activities.coach`, `openApi`), isolation probe in `inventory/activities.json` (`$B:group`).
5. CLI `activities contact-access-log` gains `--group <id>` and prints `groupId` on every row; `listContactAccessLog` takes a filter object.
6. Person data export (`lib/data-export.ts`): a group-page read shows `occurrenceId: null` and its `groupId`; `exportSessionIds` skips rows without a session. Unit tests added (coverage stays 100 %).
7. UI: `GuardianContacts` takes a `source` (`occurrence` or `group`); the empty list now also says how a guardian switches the sharing on (both pages). The widget `activities.injection.club-group-contacts` on `vereino:club:group:actions` renders the section only when the spot's `actingRole` is `coach`; `groups`' page passes the group read's acting role (`coach` first) in the spot context, so a coordinator or an administrator who does not coach the group sees nothing and no call is made. i18n en/pl with the section vocabulary variants.
8. Docs: activities and groups READMEs, the spec (REQ-037, data model, API catalogue, traceability) with a changelog file, `BACKWARD_COMPATIBILITY.md` §2 entry.

## Decisions

- The group read lists the group's participants on today's roster (a group without sessions still works); a coach assigned to one session of the group is refused here (the issue's rule: coach of the group only).
- The UI hides by the group read's `actingRole` instead of a feature check: the administrator holds `activities.coach` too, so a feature check alone would show a button that answers 403.
- Out of scope, noted: `absence-notices.ts` writes a notice id into `occurrence_id` when a notice has no session (`occurrenceId ?? row.occurrenceId ?? row.id`); with the new check it still satisfies "exactly one", but the value is not a session. Left unchanged.

## Commands and results

- `yarn typecheck` — clean.
- `npx jest src/modules/activities/lib/__tests__/data-export.test.ts` — 14 passed.
- `yarn test:integration:vereino --filter ISSUE-1801` — 2 passed (2.3 min).
- `yarn test:integration:vereino --filter TEST-052` — 2 passed (the refactored session read); `--filter TEST-X01` — 1 passed (person data export); `--filter ISSUE-628` — 1 passed (cross-club isolation, with the new probe).
- `yarn verify` — first run failed at `format:check` (`ISSUE-1801-group-guardian-contacts.spec.ts is not formatted`); formatted with Prettier, `yarn verify --from format:check` passed every remaining step through `build`.
- `yarn guard` — no blocking findings.

## Next steps

PR review and `needs-qa`; the owner may override the defaults with `## Owner decision` on #1801 before merge.
