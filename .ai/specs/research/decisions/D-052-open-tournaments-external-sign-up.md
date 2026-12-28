---
number: D-052
date: 2026-12-02
owner: Władek Kuć
source: the owner's decision session of 2026-12-02, recorded on epic E37 (#1075) and its spec story (#1080); the owner released the epic in that session and pre-approved one new module with its additive migrations
status: confirmed (direction and rules) / open (data model, migrations and the legal text, settled in the E37 spec)
supersedes: CM Q-027 of the club management spec for events ("sign-ups and payments handled outside the system"); D-041 already superseded the part about sections
---
# D-052 Open tournaments and camps: a public page, sign-up without an account, the organiser decides, the entry fee is recorded

## Context

- Clubs run tournaments, camps and open training days that teams and players from outside the club join.
- As the owner describes it (not yet recorded from an organiser), the club posts the terms on Facebook or in a group chat and collects sign-ups by phone, e-mail and spreadsheets. The entry fee is paid in cash on the day or by transfer, and the organiser ticks names off a printed list.
- Vereino can already show a club event on the public club page (REQ-025) and create a one-off `tournament` event with invited external teams (REQ-027). Nobody outside the club can sign up.
- The club management spec kept sign-ups of people who are not members outside 1.0 (CM Q-027, "to be considered as a separate specification"). D-041 opened sections to applications from non-members, but not events.
- The four interested clubs met at a tournament (D-034), so tournaments are where clubs meet each other and where Vereino can be seen.

## Decision

1. **An open event.** A tournament, a camp or an open training day gets a public page on the club's site with:
   - a description;
   - categories by age or birth year;
   - places per category;
   - a sign-up deadline.
2. **Public sign-up without an account.** Two kinds of entry:
   - **a team**: club name, contact person, e-mail, phone, number of players;
   - **an individual player**: the child's name and birth year, the guardian's contact, and the guardian's statement.

   The sign-up is confirmed by an e-mail link. A honeypot and rate limits protect the form, as in D-041.
3. **The organiser works on the phone.**
   - Entries per category.
   - Three decisions: accept, waiting list, reject.
   - A start list export (CSV and PDF).
   - Check-in on the day.
4. **The entry fee is recorded, not collected online.**
   - A fee per team or per player.
   - A lower fee for members of the club and for listed partner clubs.
   - The organiser records it as paid in cash or by transfer.
   - No online payment in this epic.
5. **Results light.** Optional final standings per category on the public page. No live scoring.
6. **Privacy.**
   - External participants' data is kept only for the event plus 30 days. Fee records follow the accounting retention.
   - No PESEL.
   - The public start list shows team names only, never children's names.
   - ⚠ The legal basis and the information text go to the lawyer batch. They block only production enablement, never building.
7. **Core, not Enterprise** (D-035), and phone first for every role except the club administrator (D-029).

## Why

- Sign-ups by phone and spreadsheet are where organisers lose time and make mistakes: places per category, late entries and who has paid.
- A public event page is a natural place for other clubs to meet Vereino.
- Recording the fee without collecting it keeps money flows unchanged. There is no new gateway, no refund flow and no new processor.
- Children's names are never public, and the data of people outside the club is gone shortly after the event (data minimisation).

## Owner decisions in the same session

- Ask First pre-approved: one new module for this epic and its additive migrations.
- Not covered, ask the owner: a new dependency, a change to another module's contract, a new sessionless route outside the spec's list, anything touching money flows beyond recording.
- The spec's open questions get recommended defaults under the auto-decide policy, **except** law, money and data deletion.

## Not decided here (for the E37 spec)

| Item | Note |
|---|---|
| Data model and owning module | where open events, categories and entries live (a new module; `activities` keeps the session) |
| Migrations | the new module's tables; any additive column elsewhere is an Ask First outside this approval |
| Fee recording | how a recorded fee reaches the club's books through `payments` without an online payment, and its accounting retention (money: owner) |
| Partner clubs | where the club lists them and how a team proves it belongs to one |
| PDF | how the start list PDF is made without a new dependency |
| Legal text | the information on processing for external participants, ⚠ lawyer batch |

## Applied in

- The product brief: row D52.
- CM Q-027 of `.ai/specs/implemented/2026-10-20-vereino-club-management.md` is marked superseded for events.
- Epic E37 (#1075) and its spec `.ai/specs/implemented/2026-12-02-vereino-open-tournaments-external-sign-up.md` (#1080).

**To change:** a superseding record approved by the owner.

**Revisit:** after the first open tournament run with a pilot club.
