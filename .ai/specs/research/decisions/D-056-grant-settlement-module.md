---
number: D-056
date: 2026-12-08
owner: Władek Kuć
source: the owner's decision session of 2026-12-08, recorded on epic E41 (#1344) and its spec story #1345
status: confirmed (direction, sources and first version) / open (data model, roles, cost unit, VAT, participant data, core or Enterprise, and every Ask First item, settled in the E41 spec)
supersedes: the grants part of D-016 (N07 for grants); closes the open question of D-018 (separate product, Vereino module or none) in favour of a Vereino module; product brief non-goal N07 narrowed (the shop stays a non-goal)
---
# D-056 Grant settlement becomes a Vereino module

## Context

- The academy coordinator named grant settlement as his biggest time sink (D-016, D-018). His club settles about 12 grants a year. Invoices are split between grants, described and tabulated by hand. A double claim (the same amount claimed under two grants) can lose a whole grant.
- D-016 kept grants out of 1.0 (N07) because the need rested on one account. D-018 opened a separate discovery track and left open whether grant settlement should be a separate product, a Vereino module or nothing.
- Clubs met since then live on municipal grants and owe annual reports (assumption A11; first-club meeting note, 2026-11-26, not public).
- The 1.0 scope is built, and Cezar has run out of decided work.
- The D-018 evidence (one settlement step by step, two or three other associations, a tool benchmark) was not collected. The owner decides without it; the risk stays recorded as A10.

## Decision

1. **Grant settlement is a Vereino module**, not a separate product. This closes D-018's open question.
2. **All sources in one grant register:**
   - municipal grants (open competitions under the public-benefit act);
   - ministry programmes (for example "KLUB");
   - PZPN, including the coach-hours grant of certified schools (D-050);
   - foundations and sponsors with a settlement duty.
3. **First version: costs and the report.**
   - A grant register: source, programme, amount, own contribution, period and budget lines.
   - Assign a cost or invoice, or a part of it, to one or more grants and budget lines. Claiming the same amount twice, across all grants, is **blocked**.
   - A statement per grant for the settlement report: costs by budget line, spent against budget, own contribution, and the participants and attendance in the grant's period and sections. Attendance comes from `activities`.
   - Export of the statement as CSV/XLSX and as a printable PDF.
4. **The spec comes first.** The new module, its migrations and any new dependency are **Ask First**. They wait for the owner's yes on the spec PR.

## Not in the first version (unless the spec shows it is needed)

- Filling a municipal portal (for example Witkac) or any government form automatically.
- Accounting or bookkeeping; KSeF beyond what Vereino already has.
- Legal interpretation of grant rules. Any rule that needs a lawyer goes to the batched lawyer list.
- The shop part of N07 stays a non-goal.

## Why

- Grant settlement is the most costly task described by a club insider. A double claim can cost a whole grant, so a hard block against it is worth more than any report layout.
- A module reuses what Vereino already holds: sections, groups, sessions and attendance (`activities`), the club's people and the many-clubs isolation (D-034). A separate product would have to rebuild all of it.
- Clubs that live on municipal grants (A11) get one more reason to keep their attendance in Vereino.

## Not decided here (for the spec)

| Item | Note |
|---|---|
| Core or Enterprise | The Enterprise spec's boundary table lists grant settlement as Enterprise. Its own rule (DD-E09, point 2) keeps legal duties in the core, and settling a public grant is a club's duty. |
| Cost unit | Whether a cost is a document (invoice, bill, contract) or a payment, and how VAT is counted. |
| Roles | Who may assign costs (club administrator, treasurer, coordinator) and who only views. |
| Budget lines | Templates per source, or lines typed in from each agreement's cost estimate. |
| Participant data | Which participant data a report needs (counts or a named list) and its GDPR basis. ⚠ lawyer list. |
| XLSX | A spreadsheet file needs a new dependency (Ask First). CSV and a print page need none. |
| Retention | How long grant documents are kept, also after a club leaves Vereino. ⚠ lawyer list. |

## Applied in

- The product brief: row D56; rows N07, D16 and D18; A11 and Q13 updated.
- Epic E41 (#1344) and its spec story #1345: `.ai/specs/2026-12-08-vereino-grant-settlement.md`.

**To change:** a superseding record approved by the owner.

**Revisit:** after the first club settles one real grant with the statement, or when a club's settlement shows that a part of the first version is not needed.
