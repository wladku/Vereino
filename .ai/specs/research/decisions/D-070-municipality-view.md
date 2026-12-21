---
number: D-070
date: 2026-12-21
owner: Władek Kuć
source: the owner's conversation with Claude Code on 2026-12-21 (a review of the whole app by role showed the municipality view chosen in Q-E04 had no spec; the owner accepted the recommended direction), recorded on epic E59 (#1840)
status: confirmed (direction, Enterprise) / open (the design and every Ask First item, settled in the Enterprise spec, which is not public)
supersedes: none
---
# D-070 A municipality gets its own view of the activities and facilities in its area (Vereino Enterprise)

## Context

- D-035 lists municipality views over many facilities and clubs in the Enterprise catalogue, and the Enterprise package spec (Q-E04, 2026-11-23) picked the municipality view as the first Enterprise module. No spec was written.
- A municipality funds children's activities, owns facilities that clubs administer for it, and wants residents to find activities for their children. Today it has no account: a club enters it as an institution and sends it the facility owner report as a CSV (facilities spec DD-22, REQ-015, REQ-R11).
- Several organisers in one municipality can already use Vereino on one instance, each in its own tenant (D-034). A school or kindergarten that wants one list of all its outside classes has the same need on a smaller scale.

## Decision

1. **A municipality gets its own view.** It has its own account and sees the activities and facilities in its area across the clubs that take part.
2. **Each club decides what it shares**, item by item: its listing in the catalogue, the facility report, aggregate counts, the status of its grants. Without the club's consent the municipality sees nothing of it, and the club can stop sharing at any time.
3. **The municipality sees only data that is already public and aggregate numbers.** It never sees the names of children or guardians, or the attendance of a named person; small groups are hidden in the counts.
4. **The first step is a public catalogue of activities for residents,** built only from what the clubs' pages already publish, accessible (WCAG 2.1 AA), with a link to each club's own page and sign-up.
5. **The municipality reads and does not edit.** Closures, schedules and clubs' data stay with the clubs.
6. **It is a Vereino Enterprise feature** (closed source, D-035; cross-club reporting is in the private repository under D-063). Clubs keep their own pages and everything they have today; nothing moves behind a key (DD-E09).
7. **The spec comes first.** New tables, migrations, read services across clubs and dependencies are **Ask First**. They wait for the owner's yes on the spec PR.

## Not decided here

The design (how the municipality's account and the clubs' consent work, what each screen shows, the reads across clubs, the threshold for small groups, licensing, data protection, phasing) is settled in the Enterprise spec. It is not public. Questions of data protection, public procurement and digital accessibility go to the batched lawyer list.

## Applied in

- The product brief: row D70, scope.
- Epic E59 (#1840) and its spec story.

**To change:** a superseding record approved by the owner.

**Revisit:** after the first municipality has used its view for a quarter.
