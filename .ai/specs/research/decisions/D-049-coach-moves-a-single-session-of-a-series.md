---
number: D-049
date: 2026-12-01
owner: Władek Kuć
source: the owner's decision in a Claude session on 2026-12-01 ("Trener nie może zmienić zajęć w cyklu w całości - to należy do koordynatora, ale musi mieć możliwość zmiany pojedynczych treningów z cyklu."), after a demo-video recording found that a coach on `main` cannot move a training of a series
status: confirmed
supersedes: DD-A05 of `.ai/specs/implemented/2026-11-14-vereino-parity-groups-and-activities.md` in part (coaches and the sessions of a series)
---
# D-049 A coach moves a single session of a series; the series stays the coordinator's

## Context

- DD-A05 of the groups and activities parity spec lets a coach edit and cancel the one-off events of the groups they coach, "never the sessions of a series". Its rejected alternative was "moves stay the coordinator's only".
- On `main` this holds:
  - `mayEditSession` in `activities/commands/occurrences.ts` lets a coach edit only a session of a one-off activity.
  - The coach's edit form at `/club/occurrences/[id]/edit` refuses a session of a series with `coach_edit_series_session`: "this session is moved by the section coordinator".
- The coach is the one who knows that this Thursday's training moves to Friday: the pitch is taken, there is a school trip, the coach is away. Sending every such change to the coordinator adds a round trip. The coordinator may also not be the one to talk to the families.
- A coach may already cancel a session of a series where the club allows it (`coach_may_cancel`, #215). A move is the gentler change.
- Found while recording the demo scenario R06, which promises that the coach moves a training.

## Decision

1. **A coach may move a single planned session of a series of a group they coach.**
   - They may change the date, the start, the end, the club place, the gathering time and the declaration deadline.
   - They use the same phone form as for a one-off event (`/club/occurrences/[id]/edit`).
   - The move detaches the session from its series, as a coordinator's move does today.
2. **The series itself stays with the section coordinator and the administrator.** A coach does not change the recurrence rule, the default place or the default times of a series. A coach also does not move several sessions at once.
3. **The same checks and notices as any move.**
   - The collision check of the place and the coach applies (409).
   - The session keeps a club place: a typed venue stays for one-off activities only (`venue_requires_one_off`).
   - The change is announced once to the session's audience (REQ-A09). Because a coach made it, the section's coordinators are told as well. This is the existing audience rule.
   - Every move is audited and can be undone by the same coach.
4. **Not a club setting.** Every club gets it; the owner calls it a must. Cancelling stays governed by `coach_may_cancel`, as before.
5. **Unchanged:**
   - The session of a club event part is moved only by those who manage the event (DD-T06).
   - Cancelled and settled sessions are not edited.
   - A coach acts only on the groups they coach.

## Consequences

- DD-A05 and the rule "Who edits a session" of the groups and activities parity spec read, from this decision on: a coach may edit a planned session of a group they coach. That covers a session of a one-off activity, and a single session of a series, which the edit detaches. The series itself is edited only by a coordinator of the section or the administrator.
- No migration and no contract change.
  - `PATCH /api/activities/occurrences/{id}` refuses fewer requests: 403 `coach_edit_series_session` is no longer returned for a coach of the group.
  - The read flag `mayEdit` turns true in more cases.
- The demo scenario R06 can be recorded as written once this is built.

## Open questions

- **Q1 (non-blocking):** may a substitute coach of a single session, who is not a coach of the group, move that session? Proposed: no. A substitute runs the session; the group's coach or the coordinator moves it.
