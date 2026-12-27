# Run: fix #1664 item 4 — strip an anonymised person's audit rows

- **Trigger:** cezar run `0d47b999` (`om-auto-fix-issue`, workflow `vereino-issue`), issue #1664, 2026-12-27. Item 4 was blocked on the owner's decisions of 2026-12-16 (option A: wait for the platform) and 2026-12-23 (build it once the Open Mercato 0.11.0 upgrade #1930 is merged); #1930 merged as `87fed0002`.
- **Branch:** `fix/issue-1664-audit-strip-on-anonymize`; worktree `.ai/cezar/worktrees/0d47b999-…`.
- **Spec:** people life-cycle spec (`.ai/specs/implemented/2026-11-14-vereino-people-life-cycle-and-data-entry.md`, REQ-L05, S9.6, V-L03). Items 1–3 shipped in #1667 (run log `2026-12-16-fix-issue-1664-anonymization-audit-personal-data.md`).

## Goal

After an anonymisation no stored action-log row may still hold the person's data: the snapshots of every person command and the redo inputs written before #1667. Owner decision (option A): `people.persons.anonymize` calls `ActionLogService.stripForResources` for the person, and a one-off `people audit-strip --anonymized` CLI runs it once for the people already anonymised; nothing is stripped before the owner runs it.

## Steps

1. Duplicate guard (only this run of #1664 queued or running); the earlier claim (run `c36c20cf`) ended with #1667 merged. Claimed again (assignee, `in-progress`, 🤖 comment).
2. Read the installed platform code (`audit_logs/services/actionLogService.ts` 1524–1640, `audit_logs/lib/privacy.ts`): the strip matches `resource_id`, `parent_resource_id` or `related_resource_id` in the tenant (organization filter by ref), nulls `command_payload`, snapshots, `changes_json`, `context_json`, `undo_token`, sets `stripped_at`, skips rows being undone or redone (reported as pending), and runs on the service's own Kysely connection (outside the caller's transaction).
3. `people/lib/audit-strip.ts` (pure, unit-tested): refs per person, the retry loop over pending rows, `strippedOnAnonymize` (does an anonymisation entry record a complete strip).
4. `people/services/audit-strip.ts`: `stripPersonAuditRows` (through `actionLogService`) and `auditStripAnonymized` (clubs through `clubCoreClubList`, shell caller; each club's anonymised people in that club's scope; dry run counts with `countStrippableForResources`).
5. `people.persons.anonymize`: the strip after the commit, after the photo release; the entry's context gains `auditRowsStripped`, `auditRowsPending` and, on a throw, `auditStripFailed` (warning + telemetry `people.erasure.audit_strip_failed`; the erasure stays).
6. `people audit-strip --anonymized [--apply]` in `people/cli.ts` (prints counts as JSON).
7. Small missed case from the security report (#1944 comment on #1664): `facilities.rental_series.cancel_from` (not undoable) now logs `replayable: false`; TEST-SR04 asserts both cancel entries store no payload.
8. Docs: V-L03 closed in the spec (Security note, risk table, open-check table) + changelog file; upstream record notes the adoption (status stays `fixed-upstream`, the README's set); lesson `audit-strip-runs-after-the-erasure-entry`.

## Decisions

- **Post-commit, before the bus writes the entry.** Inside the transaction the strip would commit even if the erasure rolls back (own connection). After `execute` returns, the bus writes the anonymisation entry itself, so that entry (ids, counts, kept data, S9.6) is never stripped by the anonymisation.
- **A strip failure never undoes the erasure**: it is recorded in the entry and the CLI takes the rows later.
- **The CLI skips people whose anonymisation entry records a complete strip.** The platform strip cannot keep one row, so it would null that entry's context too. For people anonymised before this fix the entry's context is lost with the rest; that is inherent to option A and is stated in the PR so the owner knows before running `--apply`.
- **Dry run by default** (`--apply` to strip), as `web_push audit-cleanup` (#1287): the owner's "nothing is deleted before the owner runs it".
- **Refs = the person id only**, as decided ("calls it for the person"). Guardianship entries name the ward as `parent_resource_id`, so the ward's consent snapshots go too; other modules' rows about the person under their own record ids (rentals, absence notices, departure requests by batch id) are not touched — listed on the issue.

## Results

- Unit: `people/lib/__tests__/audit-strip.test.ts` 8 passed, 100 % line/branch/function coverage of `lib/audit-strip.ts`.
- Integration (local, Testcontainers):
  - `ISSUE-1664-anonymization-audit-personal-data`: run 1 failed — `expect(skipping.skipped).toBeGreaterThanOrEqual(1)`, received 0: the test club had no `club_core_club_settings` row (a club's first settings save creates it), so the club list did not name it; the test now saves the settings first. Run 2 passed (36.5 s).
  - `TEST-L07`: first run failed — `expect(update?.undoToken).toBeTruthy()`, received null: the strip now nulls the earlier edit's undo token (intended). The test reads the token before the anonymisation, asserts the entry keeps no token after it and that the saved token is refused (400/404/409). Rerun: 3 passed.
  - `TEST-SR04`, `TEST-078`, `ISSUE-1955-contract-notes-erasure`, `TEST-I08`, `TEST-086`: passed.
- `yarn verify`: first run failed at `typecheck:qa` (`skipped` missing on the test's report type), then at `lint` (`require-await` / unused args in the new unit test); after the fixes `--from typecheck:qa` and `--from lint` passed, all 23 steps green.
- `yarn guard`: no blocking findings.

## Open problems / next steps

- The owner runs `yarn mercato people audit-strip --anonymized` (dry run) and then `--apply` once per environment. For people anonymised before this fix, their anonymisation entry loses its context too (the platform strip cannot keep one row).
- Not covered by the strip: other modules' rows about the person under their own record ids (for example rentals, absence notices, departure requests by batch id). Item 3's list on #1664 still applies to them.
