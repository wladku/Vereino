---
title: "An audit or access-log reference column holds only an id of the kind it names; no other id as a fallback"
modules: ["activities", "foundation"]
areas: ["module-data"]
topics: ["audit-log", "personal-data", "data-export"]
---

# An audit or access-log reference column holds only an id of the kind it names; no other id as a fallback

**Context**: `readAbsenceNotice` logged a staff read of a note with `occurrenceId: occurrenceId ?? row.occurrenceId ?? row.id`. A range or open notice has no session, so the notice's own id went into `activities_contact_access_log.occurrence_id`. A guardian's data export then listed a read "in a session" whose id existed nowhere (gap analysis round 2, P11; fixed in #1873).

**Problem**: A `?? row.id` fallback keeps a NOT NULL or "exactly one of" check quiet, so no test fails, but the row now claims a reference that is false. The access log is what a person receives on an access request, so a false reference is a correctness defect in personal data.

**Rule**: Fill a reference column of an audit or access-log row only with an id of the kind the column names. When the natural reference is missing, pick the next true one (here: the session the read came from, else the notice's session, else the group whose grant let the reader in) in a pure, unit-tested function (`noteReadReference` in `activities/lib/absence-notices.ts`). When no true reference exists and the schema needs one, do not read the data; never put another record's id in the column. Assert the reference columns, not only the row count, in the integration test.

**Applies to**: `auditedRead` callers (`extra`), `activities_contact_access_log` (`occurrence_id` / `group_id`, check `activities_contact_access_log_session_or_group`), any new append-only log with a reference column.
