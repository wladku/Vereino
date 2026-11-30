---
number: D-048
date: 2026-12-01
owner: Władek Kuć
source: the owner's conversation with Claude Code on 2026-12-01 about billing between clubs and the future Vereino company, and his acceptance of Claude's four recommendations ("Tak, przyjmij"); prices and business terms are kept outside this repository
status: confirmed (direction and rules) / open (data model, migrations and the lapse rule's legal check, settled in the E34 spec)
supersedes: none
---
# D-048 A pilot register for the operator: start, end, decision and first paid month per club

## Context

- Clubs join Vereino through a free pilot.
  - New clubs get 3 months.
  - Clubs promised six months before 2026-11-30 keep 6 months.
- After the pilot a club pays a monthly fee by a size tier, the number of active players.
- Nothing in the app records when a club's pilot started, when it ends, whether the club has decided, or from when it pays. With more clubs this cannot live in memory or in chat.
- There is no Vereino company yet to issue invoices. Charging money is out of scope for now. Later, invoices will come from an external invoicing service that supports KSeF, chosen with the accountant.
- Hosting moved to a fixed-cost VPS (D-047), so a club's fee does not depend on its infrastructure use.

## Decision

1. **The operator keeps a pilot register per club** in the superadmin area, outside every club's data:
   - start date;
   - pilot length (3 months by default, 6 for clubs promised earlier);
   - computed end date;
   - status: pilot → deciding → paid / ended;
   - first paid month;
   - size tier;
   - "pilot price guaranteed until".
2. **The pilot starts when the club's administrator activates the account in production**, after the data processing agreement is signed. Staging trials with example data do not count.
3. **Decision and first payment.**
   - The club administrator and the operator get reminders 30 and 7 days before the pilot ends.
   - The club decides by the end of the pilot.
   - The fee applies from the first day of the next full month. No month is split.
   - The one-year price guarantee counts from the first paid month.
4. **No decision.** The rule, applied only after the lawyer's check (⚠), is:
   - 14 days of grace;
   - then the club administrator has read-only access, and guardians and coaches lose access;
   - the data stays for 90 days with export;
   - then it is deleted under the agreement.

   Until the lawyer approves, nothing is restricted or deleted automatically. The register only shows the state and reminds.
5. **Size tier from one number.** On the first day of each month the register stores each club's count of active players. "Active" means a participant membership in at least one group during that month. Only the number crosses from the club to the operator: no names and no club finances.
6. **No money in the app yet.** The register produces what the operator needs to invoice by hand or through an invoicing service: who, from when, which tier. Payment collection and invoicing integration come when the company exists.

## Why

- The pilot dates and the first paid month are promises to each club, so they must be exact and visible to the operator.
- Starting at production activation is fair. Clubs that only tried the staging copy have not used Vereino with their own data.
- Charging from the next full month is simple to explain and to invoice, and it gives each club a few extra free weeks.
- Keeping club data to one aggregate number respects the isolation between clubs (D-034) and data minimisation.
- Read-only access and deletion touch children's data and the contract, so the lawyer must confirm them before they run.

## Not decided here (for the E34 spec)

| Item | Note |
|---|---|
| Data model | an operator-scoped register (proposed module name in the spec) with the fields above, and a monthly count snapshot. Migrations: Ask First. |
| Active players | the exact query (participant memberships active on any day of the month), and how adult members and several groups count |
| Reminders | channels (in-app and e-mail to the club administrator; e-mail to the operator) and the exact days |
| Lapse rule | read-only mode and deletion: ⚠ lawyer, together with the data processing agreement |
| Invoicing | the invoicing service and its API, once the company exists |

## Applied in

- The product brief: row D48.
- Epic E34 and its spec story for Cezar.

**To change:** a superseding record approved by the owner.

**Revisit:** when the Vereino company is founded, or when the first club reaches the end of its pilot.
