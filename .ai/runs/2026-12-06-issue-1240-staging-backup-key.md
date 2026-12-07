# Run: keep the staging backup decryption key out of the agents' account (M-15)

- **Trigger:** cezar `vereino-issue` run for #1240 (owner issue, author association OWNER), 2026-12-06.
- **Issue / refs / branch:** #1240; refs #1223 (owner decision 2026-12-06), #1208 (security report, finding M-15); branch `fix/issue-1240-backup-key-off-agents-account`.

## Goal

Owner decision 2026-12-06 reverses the 2026-12-05 decision on #855: the staging backup private key no longer lives
in the account that runs the agents. Update the runbook and scripts; list the key move as owner steps on the issue;
never handle the key.

## Steps

1. Duplicate guard: one later queued run for #1240 exists; this run is the earliest, so it does the work. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Read finding M-15 in the security report (PR #1226 branch) and `docs/ops/backups.md`. No script reads the staging key variables; the only key consumer is `scripts/backup-restore.mjs --identity`.
3. `scripts/backup-restore.mjs`: new `identityModeProblem`; the restore refuses an identity file with any group or other permission bit (skipped on Windows) before the bucket is contacted, so a drill run in a separate account cannot leave the key readable by the agents' account.
4. Tests: `backup.test.mjs` covers the pure function and the refusal through `main`; the identity fixtures in `backup*.test.mjs` are now mode 0600. `backup-drill.e2e.mjs` writes the identities 0600 and runs every restore as the host user (`--user uid:gid`, `HOME=/tmp`), as a real drill runs as the key's owner.
5. `docs/ops/backups.md`: rewrote *Staging drill key* (private key in the password managers only, never in the agents' account; agents prepare drills, the owner runs the decrypting step; rotation steps; old public key marked retired). Restore drill steps run as the caller's uid. The host restore step now makes the identity owned by uid 1001, mode 0400 (it was root 0600, which the uid 1001 container could not read).
6. Lesson `decryption-keys-never-in-the-agents-account`.
7. Owner steps for the key move posted on #1240.

## Decisions

- The runbook names the secret file by role, not by path (the report's A09 nit), and the new text names no home path.
- The staging hosting token in the same file ("Apply elsewhere") is left to the owner: the issue covers the decryption key only.
- No readability (`R_OK`) check: a root test runner would pass it, so its test would depend on the runner's user.

## Commands and results

- `node --test scripts/__tests__/backup.test.mjs backup-vault.test.mjs backup-files.test.mjs` (packages/app): 84 pass, 0 fail.
- `yarn test:backup` (Docker drill e2e): 6 pass, 0 fail.
- `yarn lessons:check`: valid.
- `yarn verify`: all 26 steps passed.

## Open problems / next steps

- Owner: rotate the staging key pair, remove the old private key and its copies from the agents' account, delete the staging copies encrypted to it, then post the new public key on #1240 so an agent records it in the runbook table.
