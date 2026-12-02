---
number: D-054
date: 2026-12-02
owner: Władek Kuć
source: the owner's decision session of 2026-12-02, recorded on epic E39 (#1077), which released the epic and pre-approved one new module with its additive migrations
status: confirmed (direction and rules) / open (data model, migrations, session rules and the guardian information, settled in the E39 spec)
supersedes: D-014 (the cross-club view as "later"), product brief non-goal N10
---
# D-054 One guardian account across several clubs

## Context

- Many clubs now run on one shared instance (D-034). Each club is its own tenant with one organization, so its data, roles and encryption key stay apart.
- A parent whose children train in two clubs, or whose one child trains in two clubs, needs two accounts today. Both accounts use the same e-mail address, and the parent signs in to each club at its own address.
- D-014 (2026-10-23) placed a guardian's view across several clubs "later", because 1.0 ran one club per instance and the benefit needed other clubs on Vereino. Non-goal N10 excluded it from 1.0.
- Both reasons are gone: several clubs share one instance, and four more clubs are interested (D-034).

## Decision

1. **One identity, separate club memberships.**
   - The same e-mail address invited by two clubs links to one account.
   - Each club keeps its own records and remains a separate controller of its data.
   - Nothing from club A is visible to club B's staff.
2. **A club switcher and an "all clubs" view.**
   - On the phone the guardian switches between clubs. Today, the calendar, messages and payments show the chosen club only.
   - A view "Wszystkie kluby", for the guardian only, shows one combined calendar and, per club, the list of what needs action.
3. **Notifications say which club they come from.** Each screen carries the branding of its club.
4. **Linking is explicit.**
   - When a second club invites a signed-in user, the invitation asks the user to confirm the link.
   - An existing second account is merged only by the user, after proving both e-mail addresses.
5. **Security.**
   - The cross-club isolation guard of D-034 is extended with tests for the combined views.
   - The second factor and the session rules follow the strictest club role the person holds.
6. **⚠ The information given to guardians about one account shared across several controllers goes to the lawyer batch.** It blocks only production enablement, never building.
7. **Core, not Enterprise; phone first** for every role except the club administrator (D-029).

## Why

- A parent with children in two clubs should not juggle two accounts, two passwords and two addresses.
- Keeping each club's records and roles separate keeps each club a separate controller and keeps the tenant boundary of D-034 intact.
- Explicit linking prevents one club's invitation from attaching itself to another club's account without the person knowing.
- The strictest role decides the second factor, so linking a guardian account to a staff role elsewhere never weakens that staff role's protection.

## Not decided here (for the E39 spec)

| Item | Note |
|---|---|
| Data model | the account and its club memberships in one new module; additive migrations pre-approved on the epic |
| Combined views | which routes become cross-club for the guardian, and the tests that prove staff of one club see nothing of another |
| Session rules | session length and second factor for a person with several roles in several clubs |
| Sign-in | how sign-in at one club's address reaches the other clubs, and how social sign-in fits |
| Guardian information | the text about the shared account across controllers: ⚠ lawyer, batched |

## Applied in

- The product brief: row D54; non-goal N10 and the "Later" entry for D14 superseded.
- Epic E39 (#1077) and its spec story #1082.

**To change:** a superseding record approved by the owner.

**Revisit:** after the first guardian links accounts of two pilot clubs.
