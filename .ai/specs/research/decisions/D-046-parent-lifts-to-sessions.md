---
number: D-046
date: 2026-11-28
owner: Władek Kuć
source: a parent interview the owner reported on 2026-11-28 (parents arranging lifts to and from trainings, matches and tournaments; interview note not public, still to be written up), the owner's description of the feature the same day, his remark that coaches sometimes take children to away trips themselves, and his approval of the spec outline and of the club-wide switch ("Zatwierdzam, zapisz i daj Cezarowi")
status: confirmed (direction and rules) / open (data model, migrations and the legal notice, settled in the E32 spec)
supersedes: none
---
# D-046 Parent lifts to sessions: offers, requests and a coach's transport view

## Context

- Guardians already arrange lifts in the group chat. Two guardians of 2026-10-23 describe it and value it, one wants to see who else is called up, and three families rotate driving to training (A09).
- A parent interview reported on 2026-11-28 raised the same need for trainings, matches and tournaments, in both directions.
- The owner adds that coaches sometimes take children to away trips themselves.
- What must not get worse: arranging lifts in the group chat (D09). Vereino works alongside the chat.
- There is no coach-selected squad today. "Called up" means every participant of the session's groups (R15).

## Decision

1. **The club administrator switches lifts on for the whole club.**
   - "Przewozy rodziców" in the club settings is off by default. Only the club administrator changes it.
   - While it is off, nobody in the club sees lifts: no section on the session page, no Today tile, no consent in the profile, no Transport tab. The routes refuse access.
   - Switching it off closes open offers and requests and notifies both sides of future agreed lifts. The panel asks for confirmation and says how many families it affects.
   - The change is in the audit log.
2. **Each family joins on its own.** After the club switches lifts on, each guardian turns on a consent "Biorę udział w przewozach" in the profile. Without it they neither see lifts nor are seen.
3. **Offers and requests per session and direction.**
   - A driver (a guardian, or a coach or assistant of the session) offers N free seats (1–8):
     - direction to, from, or both;
     - a general pickup place (up to 80 characters, never a home address);
     - a pickup time and a note.
   - A guardian asks for a seat for one or more of their children. The request goes either to one offer or openly to the circle, where a driver answers "Mogę zabrać".
   - Adult participants offer and ask for themselves. A teenager with an account sees their lift but does not arrange one.
4. **A child rides only with the guardian's consent.**
   - A lift exists when the driver accepts the guardian's request, or when the guardian accepts a driver's proposal to an open request.
   - A coach cannot place a child in a car without the guardian's acceptance.
   - Seats taken never exceed seats offered. A child has at most one lift per session and direction.
5. **Who sees what.**
   - The circle of a session is the consenting guardians of its groups' participants plus the session's staff.
   - For matches and tournaments it is the whole group until coach call-ups exist. Call-ups are a separate spec, and they will narrow the circle.
   - Before acceptance the circle sees the child's first name and last-name initial and the driver's or requester's name.
   - Phone numbers appear only to the two sides of an agreed lift.
6. **No chat in the app.**
   - Vereino offers a summary to paste into the group chat.
   - Messages are limited to a short note on the offer or request.
7. **Changes to the session.**
   - Offers and requests close when the session starts.
   - A cancelled session cancels its lifts and notifies both sides.
   - A moved session keeps its lifts, marked "Termin się zmienił, potwierdź", and notifies both sides.
   - Lift data is deleted 30 days after the session.
8. **The coach's transport view.**
   - On a session the coach and the section coordinator see a Transport tab, with no phone numbers:
     - cars with their passengers;
     - present children without a lift;
     - open requests.
   - The session list shows a count "Bez transportu".
9. **A private arrangement.**
   - On first use guardians and coaches acknowledge a short notice: a lift is a private arrangement between families, and the club neither organises it nor is responsible for it.
   - The text needs the lawyer.
10. **Core, not Enterprise. Phone first** for guardians and coaches. The club setting is in the panel.

## Why

- Guardians arrange lifts anyway, and the chat cannot show free seats or which children still have no transport. One place per session answers both.
- The club decides, because a lift touches its reputation and its duty of care. Off by default lets a club adopt it when it is ready, after the legal notice is approved.
- Two-sided acceptance and phone numbers only after agreement keep children's and parents' data to the minimum, as A09 warns.
- Coaches drive children in practice, so they are drivers like guardians. The guardian's acceptance still governs.

## Not decided here (for the E32 spec)

| Item | Note |
|---|---|
| Data model | a new module (proposed `lifts`) with offers and requests and their statuses. A new self consent `joinLifts` in `people` and `lifts_enabled` (default `false`) in `club_core_club_settings`. Migrations and the new module: Ask First. |
| Legal notice | the text of the private-arrangement notice and the legal basis (consent of the family assumed): ⚠ lawyer |
| Call-ups | coach-selected squads are a separate spec; lifts read "who is called up" through a contract so the circle narrows when it ships |
| Series | standing lifts across a series of sessions come later |
| Agent channel | reading lifts through the member agent channel (DD-40) comes later, under its rules |

## Applied in

- The product brief: row D46, and A09 (lifts move into the app, alongside the chat).
- Epic E32 and its spec story for Cezar.
- A low-fidelity mockup of the five guardian screens was shown to the owner on 2026-11-28.

**To change:** a superseding record approved by the owner.

**Revisit:** after the first month of lifts at a pilot club, or when call-ups ship.
