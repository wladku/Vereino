---
number: D-066
date: 2026-12-16
owner: Władek Kuć
source: the owner's conversation with Claude Code on 2026-12-15/16 (the owner picked this gap from a review of waiting product ideas and placed it in the core), recorded on epic E49 (#1650)
status: confirmed (direction, versioned club documents confirmed in the app, core) / open (document kinds, legal value, renewal, effects and every Ask First item, settled in the E49 spec; legal items on the lawyer list)
supersedes: none
---
# D-066 Participation declarations are confirmed in the app instead of on paper

## Context

- Clubs and class organisers collect paper declarations: a membership declaration, the rules of a section, a declaration of participation for a term. A team meeting note of 2026-12-07 (not public) describes one paper going from the organiser to the person who runs the classes, to the venue staff, to the parents and all the way back.
- Paper gets lost, nobody knows who has not returned it, and a new rules text means a new round of paper.
- Vereino already has the parts:
  - the club's consent texts (`club_core` `consent_texts`);
  - an append-only log of consents (`people_consent_events`);
  - regulations of a place (`regulations_text`) and terms of open events;
  - the section sign-up form (D-041) and the guardian's account on the phone (D-029).

## Decision

1. **The club keeps its declaration documents in Vereino** as texts with versions. A document applies to the club, a section or a group.
2. **A guardian, or an adult member for themselves, reads and confirms a document from the phone** (D-029). Vereino records who confirmed which version, for which person, and when.
3. **Staff see who has not confirmed yet** for a group and can remind them.
4. **A confirmed declaration can be downloaded** by the guardian and by staff.
5. **A new version asks again.** When the club changes a document, people who confirmed an older version are asked to confirm the new one.
6. **Part of the core** (public `wladku/Vereino`), not Enterprise: these are papers a club must keep anyway.
7. **The spec comes first.** New tables, migrations, contracts and dependencies are **Ask First**. They wait for the owner's yes on the spec PR.

## Not in scope

- Qualified electronic signatures or signing services, unless the lawyer says a confirmation is not enough.
- Contracts between the club and its staff.
- Writing the clubs' own documents for them.

## Why

- One confirmation in the app replaces a paper round trip, and the club sees at once who is missing.
- It reuses what Vereino has for consents (versioned texts, an append-only log), so it adds little new risk.
- Clubs and extracurricular organisers both need it, whatever the B-005 choice between them.

## Not decided here (for the spec)

| Item | Note |
|---|---|
| Legal value | Whether a confirmation in the app replaces a signed paper, and when a signature or a PDF with a signature is needed. ⚠ lawyer list. |
| Document kinds | Membership declaration, rules, participation for a term, others; whether a kind has its own rules. |
| Effects | Whether a missing declaration blocks anything (sign-up, attendance, payment), or only shows. |
| Renewal | Per season or term, or only on a new version. |
| Who confirms | A ward with an own account (from 16, D-022); two guardians; an adult member. |
| Link to sign-up | Whether the D-041 sign-up form asks for the declarations at once. |
| Download format | PDF or a printable page; what it shows. |
| Retention | How long confirmations are kept after a person leaves. ⚠ lawyer list. |
| Several clubs | A guardian with children in two clubs (D-054); clubs stay isolated (D-034). |

## Applied in

- The product brief: row D66, scope.
- Epic E49 (#1650) and its spec story.

**To change:** a superseding record approved by the owner.

**Revisit:** after the first club has run one term with declarations in the app.
