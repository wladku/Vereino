---
number: D-058
date: 2026-12-09
owner: Władek Kuć
source: the owner's decision session of 2026-12-09, recorded on epic E43 (#1356) and its spec story #1357
status: confirmed (direction, Enterprise) / open (the design and every Ask First item, settled in the Enterprise spec, which is not public)
supersedes: none
---
# D-058 Equipment and kit handover is a Vereino Enterprise feature

## Context

- Clubs hand out kits, balls, bibs and other equipment to players and coaches. They lose track of who has what, and of what came back at the end of a season (the owner's account, 2026-12-09).
- Today a handover is a list on paper or in a spreadsheet, if anything. Nobody confirms the receipt, so a missing kit becomes a dispute between the club and a family.
- Vereino already holds the club's people, guardians, groups and the kit orders of `payments`.

## Decision

1. **Vereino records equipment handovers.** A handover names the item or set, who received it, when, its condition and a deposit, if the club takes one.
2. **The receipt is confirmed** in the app by the parent or the adult member, with a code or a tap. A return is recorded the same way.
3. **The club keeps a simple stock** of its equipment and sees who holds what.
4. **It builds on the kit orders of `payments`** where that helps, so ordered kit can be handed out without typing it in again.
5. **It is a Vereino Enterprise feature** (closed source, D-035). The code and the feature spec live in the private Enterprise repository. This repository gets nothing of it beyond the generic Enterprise hooks of the Enterprise package spec.
6. **The spec comes first.** The new module, its migrations, any contract change and any new dependency are **Ask First**. They wait for the owner's yes on the spec.

## Not in it

- The value of the stock in the accounts, a shop, ordering from suppliers.
- Legal interpretation. Any rule that needs a lawyer goes to the batched lawyer list.

## Why

- Lost equipment costs a club money every season, and a confirmed receipt settles who has it.
- A small club can run without it, it fulfils no legal duty, and it takes nothing away from the core. It passes the boundary rule of the Enterprise package spec (DD-E09).
- It reuses what Vereino already has: people and guardians, groups, the many-clubs isolation (D-034) and the kit orders of `payments`.

## Not decided here

The design (data, roles, confirmation, deposits, retention, phasing) is settled in the Enterprise spec. It is not public.

## Applied in

- The product brief: row D58.
- Epic E43 (#1356) and its spec story #1357.

**To change:** a superseding record approved by the owner.

**Revisit:** after the first club has run one season's handovers and returns in Vereino.
