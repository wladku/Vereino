# Run: issue #1381 — club export written by the worker is not visible to the app

- **Trigger:** cezar `vereino-issue` run `453b992d` (`om-auto-fix-issue 1381`), unattended.
- **Issue / branch:** #1381 (owner-filed bug, `priority-high`, `risk-medium`) / `fix/issue-1381-club-export-shared-storage`.
- **Goal:** the club administrator's export (#676) must be downloadable from the app even when the export job runs in
  another process; a missing or unreadable archive must answer a proper error and never be shown as "ready"; the size
  label reads KB for a small archive; an integration test runs the export in a worker process and downloads it through
  the app route.

## Steps

1. Duplicate guard: no other queued or running run for 1381. Issue opened by the owner; no claim, no open PR.
2. Confirmed the cause in code: `privateAttachments` uses the platform `local` driver (`resolvePartitionRoot` under the
   process's own `ATTACHMENTS_STORAGE_ROOT`); app (auto-spawned `queue worker --all`) and worker service both consume
   `club_core-club-export`; `docs/ops/deploy.md` gives the Railway app and worker no shared volume (Railway volumes
   attach to one service), and no S3 storage driver is installed (`registerExternalStorageDriver` has no caller). The
   VPS compose already mounts one `attachments` volume into app-blue, app-green and worker. The banner's plain
   `<a href download>` saved the route's 404 JSON as a failed `export.json`.
3. Claimed the issue (assignee, `in-progress`, `🤖` claim comment naming this run, worktree and branch).
4. Implemented (commit 1): a storage marker `club-exports/storage-id` in the partition (`clubExportStorageId`, read or
   created through the storage driver, so it works for any driver); the POST route puts the requester's marker into
   the queue payload; the worker hands a job of another storage back to the queue (2 s delay, up to 20 times, then
   fails it with `club_core.export.storage_not_shared`); the completed job records `storageId`; the view answers
   `export.status: "unreachable"` and the download 404 `export_unreachable` for an archive of another storage; the
   banner shows that state without a download button, downloads through `apiCall` + blob (an error answer is shown as a
   flash, nothing is saved) and shows the size in KB below 1 MB. Pure logic in `lib/club-export.ts` with unit tests.
5. Docs: `docs/ops/deploy.md` (Railway: why and how the export runs on the app; keep auto-spawned workers on, one
   replica, a redeploy empties the app disk), `docs/ops/clubs.md`, a comment on the worker volume in
   `deploy/vps/compose.yml`. Lesson `worker-stored-files-need-storage-shared-with-the-app`.
6. Integration test `ISSUE-1381-club-export-storage` (commit 2): a second `yarn mercato queue worker
   club_core-club-export` with its own `ATTACHMENTS_STORAGE_ROOT` competes for the queue during three exports; every
   archive is downloaded through the app route, the foreign disk holds no archive; the banner shows KB and downloads;
   a removed archive gives the error flash and no download; a changed marker gives the unreachable banner and 404
   `export_unreachable`; a new export works again.

## Decisions

- **No S3 driver, no boot refusal.** An S3 driver means a new dependency (Ask First, not approved on the issue), and
  Railway cannot share a volume between services. "Stream it from where it is stored" is met by running the export
  where the download is served. No process can tell at boot whether another service shares its disk, so instead of a
  boot refusal the mismatch is detected at run time (worker log `Club export handed on`, give-up code
  `club_core.export.storage_not_shared`, download log `Club export archive is in a storage this process does not
  share`). There is no `ops-status` command in this repository to extend.
- **Hand-on instead of a dedicated queue.** Workers are discovered statically and both services run `--all`; a
  marker comparison in the job is the smallest change that needs no platform or deploy change.
- **Additive contract changes only:** the new error code `export_unreachable`, the new response enum value
  `unreachable` of `GET /api/club_core/offboarding` (`export.status`; its only consumer is the banner), optional
  payload fields `storageId`/`attempt` (a job queued by an older release runs as before), the job summary field
  `storageId`.

## Commands and results

- `npx jest src/modules/club_core/lib/__tests__/club-export.test.ts --coverage`: 24 passed, `club-export.ts` 100 %.
- `yarn generate && yarn typecheck`, `yarn typecheck:qa`: clean.
- `yarn test:integration:vereino --filter ISSUE-1381`: run 1 failed in the test itself (`browserContext.addCookies:
  Invalid URL`, cookie set before the first navigation); run 2 failed on a test race (`locator.click: Test timeout`,
  the banner had already switched to the unreachable state and removed the button); run 3 **passed** (1 passed, 21 s;
  the foreign worker handed on 2 exports).
- `yarn test:integration:vereino --filter TEST-M11` (banner download changed): 1 passed (24 s).
- `yarn verify`: first run failed at `lint` (`restrict-template-expressions` in the new test), then at `format:check`
  (prettier), then at `test` (`error-codes.test.ts` lists every code; `export_unreachable` added); each fixed, then
  one full run: all 27 steps passed.
- `yarn guard`: no blocking findings.

## Review (fresh reviewer subagent) and fixes

- No important findings. Nits fixed: the storage marker is read back after writing (a reader may see a marker still
  being written; a driver that overwrites would otherwise leave two ids); the download keeps 409 `export_running`
  when the storage driver errors (`.catch` on the marker read); the banner no longer buffers the ZIP twice (the
  unread `apiCall` copy is cancelled) and revokes the object URL a moment after the click; `deploy.md` says an export
  queued across an app redeploy fails with `club_core.export.storage_not_shared`.
- After the fixes: ISSUE-1381 passed (4 hand-ons), TEST-M11 passed, `yarn verify` failed once at `lint`
  (`no-confusing-void-expression`, fixed with braces), then all 27 steps passed; `yarn guard` no blocking findings.

## Open problems / next steps

- On Railway the archive lives on the app container's disk until the next deploy; a durable shared store needs an S3
  storage driver (a dependency decision for the owner) or the move to the own host (VPS spec), where it already works.
