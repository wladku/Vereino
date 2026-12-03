---
title: "A file released after the commit needs a retry sweep; the owner-tagged attachment row is the record"
modules: ["activities", "people", "training", "attachments"]
areas: ["module-data"]
topics: ["attachments", "retention", "erasure", "post-commit", "jobs"]
---

# A file released after the commit needs a retry sweep; the owner-tagged attachment row is the record

**Context**: #1052 (security report #1032). Event pictures are deleted in the command's transaction and their stored
files released after the commit (`releasePictureFiles`). A failed release (a 409 from a stray assignment, a database or
storage error, the process stopping between the commit and the release) only went to telemetry, so an erased person's
photo could stay stored indefinitely, against retention rule R25.

**Problem**: Telemetry is not a retry. A deletion whose second half runs after the commit has no durable trace of the
pending half unless something already records it.

**Rule**: When a module releases files after the commit, give it a per-club job (and a CLI twin with `--now`) that
finds the files still stored under an owner whose row is gone and releases them again. No new table is needed when the
file's owner is the deleted record itself (`createScoped` with `entityId`/`recordId` of that record, its only
assignment): the attachment row keeps the attachment id, tenant and organization. Skip files younger than a grace
period (an upload stores its file before the owner row commits), log each failure with the attachment id and scope,
and prove the retry in an integration test with a real refusal (a stray assignment in `storage_metadata` makes
`releaseScoped` answer 409). `releaseScoped` deletes the row before the bytes, so a storage-driver failure after the
row is gone leaves bytes no app sweep can find; that part is the platform's.

**Applies to**: `activities` `release-picture-files` (#1052). `people` photo release on erasure
(`people.erasure.photo_release_failed`) and `training` image release have the same telemetry-only failure path; their
owner record may survive the deletion, so check what marks such a file as pending before reusing the sweep.
