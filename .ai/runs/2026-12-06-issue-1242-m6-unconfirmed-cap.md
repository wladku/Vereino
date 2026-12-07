# Security M-6: unconfirmed entries vs the per-event cap (docs only)

- **Date:** 2026-12-06
- **Agent / tool:** Claude Code (Opus 5.5), om-auto-fix-issue, cezar run `fa2f51dd-17fe-40a2-9291-3c76b6b1e662`
- **Trigger:** cezar queue, issue #1242 (owner decision of 2026-12-06 on #1223)
- **Spec / issue / branch:** `.ai/specs/implemented/2026-12-02-vereino-open-tournaments-external-sign-up.md`; #1242, refs #1223, #1208; branch `docs/issue-1242-open-events-cap-abuse-note`
- **Status:** completed

## Goal

Record finding M-6 of the security report since 2026-11-29 (unconfirmed entries count against the 300-entry cap per
event, so the public sign-up can be filled) in the *Abuse* part of the open-tournaments spec as an accepted risk with a
later mitigation option. The owner chose no code change now.

## Steps

1. Duplicate guard: one other run for #1242 (`c7deb922`, queued 17:49Z) was created after this one (17:34Z); this run
   proceeds.
2. Claimed #1242 (assignee, `in-progress`, `🤖` comment naming the run, worktree and branch).
3. Read the M-6 entry of `docs/compliance/sec-report-since-2026-11-29.md` (branch `docs/issue-1208-security-report-merges`)
   and the code: `assertEntryCap` in `open_events/commands/entries.ts` counts `LIVE_STATES` (`unconfirmed` included)
   and runs in `open_events.entries.submit` and `open_events.entries.add`; `open_events:expire-unconfirmed` deletes
   unconfirmed rows after 24 hours; the organiser's lists never show unconfirmed entries.
4. Added an "Accepted risk" sub-bullet to *Security, Privacy, and Compliance → Abuse* and one changelog file.
5. `yarn verify`.

## Decisions

- Kept to the facts the report already states (no exploit detail; public repository).
- Stated that the organiser's "Add entry" meets the same cap, because the code shows it does; an earlier draft wrongly
  said the organiser sees unconfirmed entries in M-OE3.
- The spec stays in `implemented/` with its status unchanged: this records a risk, it does not reopen the spec.

## Files changed

- `.ai/specs/implemented/2026-12-02-vereino-open-tournaments-external-sign-up.md`
- `.ai/specs/changelog/2026-12-02-vereino-open-tournaments-external-sign-up/2026-12-06-issue-1242-m6-unconfirmed-cap.md`
- `.ai/runs/2026-12-06-issue-1242-m6-unconfirmed-cap.md`

## Commands and results

- `yarn verify`: all 26 steps passed (lint 187 s, build 111 s). No integration test: docs-only change, no test ids added or edited.

## Open problems / next steps

- None for this issue. The report's "go deeper" item (audit unconfirmed rows against quotas in every public sign-up
  form) stays with #1223.
