---
title: "A file a queue worker stores must be readable by the app that serves it"
modules: ["club_core", "platform"]
areas: ["architecture", "debugging"]
topics: ["attachments", "storage", "queue-workers", "railway"]
---

# A file a queue worker stores must be readable by the app that serves it

**Context**: #1381 (2026-12-09). The club administrator's export (#676) ran on Railway's `worker` service and stored
the archive in the `privateAttachments` partition with the platform `local` driver; the download route ran on the
`app` service, another container with another disk. The banner said "Export ready", and the download answered 404 JSON
that the browser reported as a failed `export.json`. Unit tests, the integration test (one machine, one disk) and the
VPS compose (one shared `attachments` volume) all passed.

**Problem**: With `QUEUE_STRATEGY=async` both the app (auto-spawned workers) and the worker service consume every
queue, so a job lands on either process. The `local` storage driver writes under the process's own
`ATTACHMENTS_STORAGE_ROOT`; Railway volumes attach to one service only and no S3 driver is installed, so nothing a
worker stores is visible to the app there. A test on one machine never shows it.

**Rule**: A worker job that stores a file for a later request must either run where the serving process sees the same
storage or detect that it does not. Reuse the club export's pattern (`club_core/lib/club-export.ts`,
`services/club-export.ts`): a storage marker in the partition (`club-exports/storage-id`), the requester's marker in
the queue payload, hand the job back to the queue from a process with another marker, record the marker on the
finished job, and report an archive of another storage as unreachable instead of "ready". A browser download of such a
file goes through `apiCall` + blob, never a bare `<a download>`, so an error answer is shown, not saved. An
integration test of it starts a second `yarn mercato queue worker <queue>` with its own `ATTACHMENTS_STORAGE_ROOT`
(`ISSUE-1381-club-export-storage`).

**Applies to**: any module whose worker, scheduled job or subscriber stores attachments that a route later serves;
`deploy/vps/compose.yml` (app and worker mount the same `attachments` volume); `docs/ops/deploy.md` (Railway).
