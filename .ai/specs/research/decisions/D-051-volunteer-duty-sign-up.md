---
number: D-051
date: 2026-12-02
owner: Władek Kuć
source: owner decision session 2026-12-02 (epic #1074, "E36 — Volunteer duty sign-up for sessions, matches and tournaments"), where the owner released the epic, pre-approved one new module with its additive migrations and set the rule for open questions
status: confirmed (direction and rules) / open (data model, retention and the legal basis, settled in the E36 spec)
supersedes: N16 (volunteer duty sign-up planned for 1.1) and the "volunteer duty sign-up (1.1)" item of the brief's Later scope
---
# D-051 Volunteer duty sign-up for sessions, matches, tournaments and club events

## Context

- Volunteer-run clubs rely on parents for duties around sessions, matches and tournaments: the kiosk, the scorer's table, setting up the pitch, transporting kit, the first-aid point.
- Today the duties run on group chats. A coordinator posts a list, parents answer in the thread, and nobody sees at a glance which duties are still free, who withdrew late, or which families carry most of the load.
- The brief kept volunteer duty sign-up out of 1.0 and planned it for 1.1 (N16, Scope → Later). With the 1.0 scope built, the owner moves it into scope.
- What must not get worse: arranging things in the group chat (D09). Vereino works alongside the chat, not instead of it.
- Parent lifts (D46) already settled the circle of a session (guardians and adult participants of its groups), the short name "Anna K." (DD-29) and phone numbers shown only to whoever needs them. Duties reuse those rules.

## Decision

1. **Duty slots.**
   - A slot sits on a session, a match, a tournament or a club event.
   - It has a name, a time window, a number of people and optional notes.
   - A section keeps templates of slots, for example "Mecz domowy: 2× bufet, 1× stolik, 2× rozstawienie", applied to an event in one step.
2. **Who can sign up.**
   - The guardians and adult participants of the event's groups. Optionally a slot is open to the whole section.
   - Staff can assign a person to a slot. The assignment holds only after the person accepts.
3. **Sign-up from the phone, one tap.**
   - A volunteer withdraws freely until a cut-off the club sets.
   - After the cut-off a withdrawal becomes a swap request, which goes to the circle and to the coordinator. The volunteer stays on the slot until someone takes it over or the coordinator releases them.
4. **Reminders and help.**
   - Volunteers get a reminder the day before and 2 hours before their duty.
   - The coordinator sees the unfilled slots and can send "Poproś o pomoc" to the circle.
5. **Fairness view for the coordinator.** Duties per family this season. It is visible to the coordinator only; there is no public ranking.
6. **Privacy.**
   - Other members see the first name and the initial of the surname of who signed up.
   - The phone number is shown only to the coordinator.
7. **Club switch.** Duties are a club setting, off by default.
8. **Core, not Enterprise.** Phone first for every role except the club administrator (D29).

## Owner rules for the epic (2026-12-02)

- **Ask First pre-approved:** one new module for this epic and its additive migrations.
- **Not covered, ask the owner:**
  - a new dependency;
  - a change to another module's contract;
  - a new sessionless route outside the spec's list;
  - anything touching money flows beyond recording.
- **Open questions** in the spec get recommended defaults under the auto-decide policy, except law, money and data deletion.
- **Legal items** go to the owner's single lawyer consultation. They block only production enablement, never building.

## Why

- Parents already do the duties. A list per event that shows free places and fills from the phone takes the counting out of the group chat.
- The cut-off with a swap request keeps a late withdrawal from silently leaving a hole: someone takes the slot over, or the coordinator knows in time.
- The fairness view answers a coordinator's real question (who has not helped yet) without shaming families in public.
- Off by default lets each club adopt duties when it wants them, as with lifts (D46).

## Not decided here (for the E36 spec)

| Item | Note |
|---|---|
| Data model | the new module (proposed `duties`): slots, sign-ups, templates and its own club settings (switch, cut-off) |
| Events and club events | which session kinds and club-event surfaces carry slots |
| Push | Vereino has no push (N02); "push/e-mail" becomes in-app and e-mail until push exists |
| Season | what "this season" means for the fairness view |
| Retention | how long slots and sign-ups are kept (data deletion: owner) |
| Legal basis | the basis for processing volunteers' names and showing them to other families: ⚠ lawyer |

## Applied in

- The product brief: row D51 in the decision log; N16 superseded; "volunteer duty sign-up (1.1)" removed from Later.
- Epic E36 (#1074) and its spec story #1079.

**To change:** a superseding record approved by the owner.

**Revisit:** after the first season of duties at a pilot club.
