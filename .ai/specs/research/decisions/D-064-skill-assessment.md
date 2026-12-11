---
number: D-064
date: 2026-12-11
owner: Władek Kuć
source: the owner's conversation with Claude Code on 2026-12-11, accepted with "tak", recorded on epic E47 (#1436) and its spec story #1437
status: confirmed (direction, Enterprise, the second narrowing of N01) / open (the design and every Ask First item, settled in the Enterprise spec, which is not public)
supersedes: none; narrows N01 a second time, after D-038
---
# D-064 Skill assessment with a methodology library is a Vereino Enterprise feature

## Context

- A swimming school that is a design partner places a few hundred children into levels by hand. At sign-up it needs to know what a child can already do; before each term it needs the coaches' current view to rebuild its groups.
- Football clubs ask for the same: regular notes on each player's progress, used by the coordinator and reported to guardians after each round, quarter or term.
- Each discipline measures different things, so the criteria cannot be fixed in code.
- Brief row N01 kept assessments out of scope; D-038 already narrowed it for training outlines and the medical certificate expiry date.

## Decision

1. **Vereino supports skill assessment of participants.** A section works with a skill sheet chosen from a library of methodologies, copied and edited, or built by the club.
2. **Three moments use the sheet:** a short questionnaire for guardians at sign-up, periodic assessments by coaches on a cycle the club sets, and, for football, scorers and assists on an existing match score.
3. **Guardians see a descriptive progress card**, never a comparison with other children. The coordinator uses the assessments to plan groups.
4. **Library templates are written in Vereino's own words**, "based on" published national models with the source named. Licensed federation material is never copied.
5. **It is a Vereino Enterprise feature** (closed source, D-035). The code and the feature spec live in the private Enterprise repository. This repository gets nothing of it beyond the generic Enterprise hooks of the Enterprise package spec.
6. **The spec comes first.** The new module, its migrations, any contract change and any new dependency are **Ask First**. They wait for the owner's yes on the spec.

## Not in it

- Scouting, talent identification, rankings of children, medical data and performance analytics. They stay out under N01.
- Any copy of licensed federation material.
- Legal interpretation. Retention and the profiling question go to the batched lawyer list.

## Why

- Placing children into levels and rebuilding groups is manual work that grows with every child, and guardians ask what their child has learned.
- The criteria differ per discipline and per club, so a library with a custom sheet serves both swimming and football without code per sport.
- Every club that moves to production on Vereino gets the Enterprise licence in its package (owner, 2026-12-11), so Enterprise here protects the feature against copying; it is not a paywall for clubs.
- It reuses what Vereino already has: sections and groups, the section sign-up (D-041), the Today screen, match scores, notifications, the library pattern of D-038 and the many-clubs isolation (D-034).

## Not decided here

The design (data, scales, the library and its licences, roles, reminders, the progress card, retention, phasing) is settled in the Enterprise spec. It is not public.

## Applied in

- The product brief: row D64 and the N01 row.
- Epic E47 (#1436) and its spec story #1437.

**To change:** a superseding record approved by the owner.

**Revisit:** after the first club has run one full assessment cycle and sent its progress cards.
