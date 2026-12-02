# Run: retry releasing event picture bytes after a failed post-commit release (#1052)

- **Trigger**: cezar `vereino-issue` run `b6a498e4-5384-46a2-967d-27df9d4a7d8d` (label `cezar` on #1052), skill `om-auto-fix-issue`.
- **Issue**: #1052 (owner, `bug`, `security`, A04; found by the security report #1032 on PR #897).
- **Branch**: `fix/issue-1052-retry-picture-release`.
- **Route**: `debugging` + `module-data` (activities); delivery `spec-pr` (direct: bug fix, no spec change needed).

## Goal

A deleted picture's stored file whose release after the commit failed must be recorded (attachment id and scope) and
retried until it is released (retention rule R25), with a test proving the retry.

## Steps

1. Duplicate guard: no earlier run for #1052. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Read `releasePictureFiles` (`services/club-event-pictures.ts`), the upload (`createScoped` with the picture as owner
   and only assignment) and the platform `releaseScoped`.
3. Decision: no new table (a migration is Ask First and unapproved). The attachment row of a picture's file names the
   picture as owner (`entityId` `activities:club_event_picture`, `recordId` = picture id), so it already records the
   pending release with attachment id, tenant and organization. A daily per-club job finds those files whose picture
   row is gone and releases them again.
4. Implemented: `lib/picture-release.ts` (pure selection: uuid owner, no row, stored at least one hour ago),
   `releaseUnreleasedPictureFiles` in the service, the `system_job` command
   `activities.club_event_pictures.release_files`, the worker and club job `activities:release-picture-files` (daily
   04:30 club time), the CLI `activities release-picture-files --tenant --org [--now]`, audit label (en, pl). A failed
   release now also logs a warning with attachment id and scope; telemetry gets them as attributes.
5. `docs/compliance/retention.md` R25 names the job; `ISSUE-629` counts one more sweep schedule (27).
6. Tests: unit `picture-release.test.ts` (100 %); integration `ISSUE-1052-picture-release-retry` with a real refusal
   (a stray assignment makes `releaseScoped` answer 409): grace run finds nothing, a run while the cause remains finds
   it and fails, after the cause is gone the next run releases it, the live picture keeps its file, a further run
   finds nothing.
7. Lesson `failed-file-release-needs-a-retry-sweep`.

## Decisions

- Job, not only an operator command: the AC asks for a retry "until it succeeds"; the CLI is the job's twin.
- One-hour grace: an upload stores its file before its picture row commits.
- Not added to `set-up-club` (as with `activities:szsp-planning-reminders`, #1020): a new club gets the job row through
  `initClub` on club creation; a club created before this change needs its row (operator note in the PR).

## Open problems

- The platform `releaseScoped` deletes the attachment row before the stored bytes; a storage-driver failure after the
  row is gone leaves bytes no app sweep can see (upstream).
- `people` photo and `training` image releases have the same telemetry-only failure path (lesson names them).

## Commands and results

- `yarn typecheck`: first run failed (`attachmentId` not a telemetry context key; moved into `attributes`), then green.
- `npx jest src/modules/activities/lib/__tests__/picture-release.test.ts --coverage`: 3 passed, 100 % lines/branches/functions.
- `yarn test:integration:vereino --filter ISSUE-1052`: 1 passed (1.7m).
- `yarn test:integration:vereino --filter ISSUE-629`: 2 passed (2.8m).
- `yarn verify`: failed at `lint` (`no-unnecessary-type-conversion` in the new spec: `String(rows[0]?.attachment_id)`); fixed, `yarn verify --from lint`: all steps passed (generate and the typechecks passed in the first run).
- `yarn guard`: no blocking findings.
