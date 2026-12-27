---
title: "feat(audit_logs): strip a subject's action-log rows on erasure (redo input, snapshots, context)"
status: fixed-upstream
channel: issue
upstream: "https://github.com/open-mercato/open-mercato/pull/12304"
found: 2026-12-16
open_mercato_version: 0.10.1
---

## Upstream evidence

- The command bus stores the raw command input as `action_logs.command_payload.__redoInput` unless the handler returns `replayable: false` or `redoInput` (`packages/shared/src/lib/commands/command-bus.ts`, `main` at `dfb5dded5`, lines 1438–1441; installed 0.10.1 lines 1064–1068). The audit rows also keep `snapshot_before`/`snapshot_after`. An app that anonymises a person clears its own rows; 0.10.1 has no contract to strip the person's audit rows, so their values outlive the erasure (Vereino #1664; people life-cycle spec V-L03).
- Upstream `main` added it on 2026-12-12: `feat(data_exit): GDPR subject anonymization and permanent hard deletion (#12304)` — `ActionLogService.countStrippableForResources` and `stripForResources(scope, refs)` null `command_payload`, both snapshots, `changes_json`, `context_json` and `undo_token` of every row whose resource, parent or related id names the subject, and set `stripped_at`. Not in a release yet (latest `v0.10.1`, 2026-11-25).
- Duplicate search (2026-12-16, `gh search issues --repo open-mercato/open-mercato`): "redoInput", "audit log personal data erasure", "anonymize action_logs snapshot", "redo input raw", "GDPR erase audit" — no open issue; #2980 (retention prune) is related, not the same.

## Vereino workaround

`people` (#1664) stores no personal data as redo input (`replayable: false`, or ids with a `redo` from `snapshotAfter`; `people/lib/audit-redo.ts`). The snapshots of earlier rows and the rows written before #1664 still hold the old values (V-L03); the owner decides on #1664 whether to scrub them now or to call `stripForResources` from `people.persons.anonymize` once the release that ships #12304 is installed.

## Text to file

Nothing to file: #12304 covers it. Keep this record until Vereino installs the release that ships it, then wire `stripForResources` into the anonymisation and set the status here.

## Upgrade check

Released in Open Mercato 0.11.0: `ActionLogService.stripForResources(scope, refs)` (`audit_logs/services/actionLogService.ts:1553`). Adopting it in the person erasure is #1664 (#1930).

## Adopted

2026-12-27 (#1664): `people.persons.anonymize` calls `stripForResources` for the person after its commit, and the shell-only `people audit-strip --anonymized [--apply]` covers the people anonymised before. The strip has no way to keep one row, so it also nulls the context of the subject's own erasure entry when run after it; Vereino skips people whose erasure already stripped their rows. Nothing to file.
