---
number: D-067
date: 2026-12-16
owner: Władek Kuć
source: the owner's conversation with Claude Code on 2026-12-15/16 (the owner picked this gap from a review of waiting product ideas and chose Vereino Enterprise for it), recorded on epic E50 (#1651)
status: confirmed (direction, Enterprise) / open (the design and every Ask First item, settled in the Enterprise spec, which is not public)
supersedes: none
---
# D-067 A host venue that lends rooms to an organiser gets its own view (Vereino Enterprise)

## Context

- Many children's activities happen in rooms the organiser does not own: a club trains in a school hall, a class organiser runs sessions in kindergartens, schools and community centres.
- The venue's staff need to know who runs what, when and in which room. A team meeting note of 2026-12-07 (not public) describes kindergarten staff who forget that a class is on that day.
- Vereino's core knows the other side already: institutions and places (`club_core`), the facility module with its calendar, outside renters and season rentals, and the hours the club rents from other owners.

## Decision

1. **A host venue gets its own view** of the sessions an organiser runs in its rooms: who, what, when and where.
2. **The venue's staff get reminders** about the sessions.
3. **The use of the venue's rooms can be settled** between the organiser and the venue.
4. **It is a Vereino Enterprise feature** (closed source, D-035). The code and the feature spec live in the private Enterprise repository. This repository gets nothing of it beyond the generic Enterprise hooks of the Enterprise package spec.
   - Every club that moves to production on Vereino gets the Enterprise licence in its package (owner, 2026-12-11), so Enterprise here protects the feature against copying; it is not a paywall for clubs.
5. **It builds on the core's institutions, places and facility calendar.** Any change the core needs (for example a read seam) is additive and named in the Enterprise spec.
6. **The spec comes first.** New tables, migrations, contracts and dependencies are **Ask First**. They wait for the owner's yes on the spec PR.

## Not decided here

The design (who at the venue gets access and how, what they see, reminders, settlement, data protection, phasing) is settled in the Enterprise spec. It is not public.

## Applied in

- The product brief: row D67, scope.
- Epic E50 (#1651) and its spec story.

**To change:** a superseding record approved by the owner.

**Revisit:** after the first venue has used its view for a month.
