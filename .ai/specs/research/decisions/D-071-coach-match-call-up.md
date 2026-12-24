---
number: D-071
date: 2026-12-22
owner: Władek Kuć
source: gap analysis round 2 (`.ai/analysis/2026-12-22-gap-analysis-round-2.md`, PR #1861, item P18); the owner approved it on 2026-12-22 (decision on #1859) and asked for the decision record and the spec now, with the build after E53 and E54; recorded on #1878
status: confirmed (direction; the design and every Ask First item approved by the owner on 2026-12-22 in the spec `.ai/specs/implemented/2026-12-22-vereino-match-call-up.md`, PR #1886)
supersedes: none
---
# D-071 The coach calls up the squad for a match

## Context

- A coach cannot choose who is called up for a match. Every feature that needs a call-up treats the whole group as called up and waits for "a separate spec":
  - D-046 (point 5 and *Not decided here*) and the parent lifts spec (LF-D05): the circle of a match is the whole group "until coach call-ups exist";
  - the web push spec's non-goals: "no call-up concept exists yet";
  - the optional DI seam `lifts.calledUp` (`lifts/services/directory.ts`) has no registration;
  - `calledUpChildren` in `activities/services/calendar.ts` returns the roster's other participants;
  - the coach's "match squad" block (`activities/components/club/MatchSquad.tsx`, #682) lists the players whose declaration is not "no", with their medical status. The coach chooses no one.
- Brief assumption A09 (guardians want to see who is called up, to arrange lifts) rests on it. Rule R15 already lets a club show guardians the other called-up children of consenting families.
- Match days are the weekly peak of a football club, and KS Victoria starts its spring round soon. Lifts, push and the guardian's "who else plays" view all get better on the day a squad exists, because the seam is already there.

## Decision

1. **The coach picks the squad** for one match session, on the phone, from the session's group. The people who check attendance off may do it — the session's coaches, the section coordinator and the club administrator; nobody else.
2. **Matches, sparrings and tournaments only.** Trainings and other sessions keep the whole group.
3. **No squad means the whole group**, exactly as today. A squad, once sent, narrows "who is called up" for that session everywhere.
4. **Guardians and the player see "called up" or "not called up"** for their own child on the session. "Not called up" is never shown to anyone else but the session's staff.
5. **Other guardians see the called-up children's names only under R15**: only when the club shows called-up children and only for children whose guardian consented. The squad narrows that list; it adds no one.
6. **Lifts, push and the calendar read the squad through their existing seams.** The call-up registers `lifts.calledUp`; the call-up notice joins the push category "attendance"; the calendar's called-up list reads the squad. A family that already holds a lift on the session keeps reaching it when its child is left out.
7. **It is core, not Enterprise.**
8. **The spec comes first.** The migration, the new routes and commands, the notification type and the isolation probes are **Ask First**. The owner approved them on 2026-12-22 (Q-SQ01 to Q-SQ03 of the spec, PR #1886); phase 1 is built after E53 and E54.

## Not decided here

The data model, the routes, the notice texts, what happens to a declaration or a lift of a child left out, a reserve list, and the phases are settled in the spec `.ai/specs/implemented/2026-12-22-vereino-match-call-up.md`. Whether "not called up" may be shown to the child and the guardian only (point 4) and the R15 reading of point 5 go to the batched lawyer list as a light item.

## Applied in

- The product brief: row D71.
- The spec `.ai/specs/implemented/2026-12-22-vereino-match-call-up.md` (#1878).

**To change:** a superseding record approved by the owner.

**Revisit:** after the first club has played a month of matches with squads.
