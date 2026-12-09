---
number: D-060
date: 2026-12-09
owner: Władek Kuć
source: the owner's conversation with Claude Code on 2026-12-09, accepted with "tak", recorded on epic E45 (#1388) and its spec story #1389
status: confirmed (place, audience, aggregate-only rule, comparison by register status, billing basis in the register) / open (metric set, storage, retention, the "gone quiet" threshold and every Ask First item, settled in the E45 spec)
supersedes: none; extends D-048 (the pilot register) with usage statistics next to it
---
# D-060 The operator sees usage statistics of every club, next to the pilot register

## Context

- The owner runs Vereino's multi-club instance (D-034) and keeps a pilot register per club (D-048, E34).
- The register shows the status, the dates, the monthly count of active players and the size tier. It does not show whether a club actually uses Vereino.
- The owner wants to:
  - tell a healthy pilot from a club that has gone quiet;
  - compare pilot clubs with paying (target) clubs;
  - keep the billing basis in the same place later.
- The only usage view today is the pilot report of E27-S03 (#820). It shows leading indicators to one club's administrator, inside that club. No view shows usage across clubs.
- The operator must not read a club's personal data (D-034, D-048 §5). The register already proves the pattern: a club job sends one number per club and month to the operator scope (pilot register spec DD-PR06).

## Decision

1. **Where and who.**
   - The statistics live in the operator panel (`/backend/operator/...`), next to the pilot register.
   - Only the dedicated `operator` role in the operator scope sees them (pilot register spec DD-PR10).
   - Not a superadmin account: a superadmin can open any club's data.
2. **Only aggregate numbers cross from a club.**
   - No names, no personal data and no club money amounts (D-034, D-048 §5).
   - A club job writes counts per club and period, the way the monthly snapshot of active players does (DD-PR06).
3. **Pilot versus target clubs.**
   - The statistics can be filtered and compared by register status: pilot, deciding, paid and ended.
   - Clubs that are not counted (staging) are shown apart.
4. **The billing basis stays in the register.**
   - The register already holds who pays, from when and by which tier.
   - This epic may add a monthly export of that basis.
   - Invoicing, prices and KSeF stay out (E34; there is no company yet, D-048 §6).

## Proposed first version (the owner may change it on the spec PR)

- Per club and per day (stored), shown per week and per month:
  - accounts that signed in during the last 7 and 30 days, by role (club administrator, coach, guardian, adult participant);
  - sessions held, and sessions with attendance recorded;
  - events and messages sent;
  - charges issued and charges paid (counts only);
  - active players (from the register's snapshot).
- The club's last activity date and a "gone quiet" flag: no sign-in by a coach or an administrator for N days. The operator gets an e-mail.
- A list across clubs with a trend per club and filters by register status, and a club detail with charts over time.
- A monthly CSV export of club, register status, first paid month, size tier and active players. It is the basis for invoicing by hand.

## Why

- Reminders and dates (D-048) say when a pilot ends. They do not say whether the club will want to pay. Usage is the earliest signal of that.
- A quiet club found after two weeks can still be helped. Found at the end of the pilot, it is lost.
- Comparing pilots with paying clubs shows what "healthy" looks like on this instance.
- Counts only, written by the club's own job, keep the isolation between clubs (D-034) and data minimisation. The operator account can still open no club.
- Keeping the billing basis in the register avoids a second record of who pays.

## Not decided here (for the E45 spec)

| Item | Note |
|---|---|
| Metric set | the exact metrics of the first version and the definition of each |
| Storage | daily or monthly rows; how long rows are kept, and what happens to them when a club leaves |
| Sign-ins | from an existing source (the platform's last sign-in time) or a new event |
| Roles | whether an adult participant counts as a separate role or with the guardians |
| "Gone quiet" | the threshold (proposed: 14 days without a sign-in by a coach or an administrator) and the e-mail |
| Ask First | new tables and their migration, any change of the `AGENTS.md` exception entries, a chart dependency if the platform's charts are not enough |

## Applied in

- The product brief: row D60, the operator in Target group and stakeholders, and Scope.
- Epic E45 (#1388) and its spec story #1389: `.ai/specs/2026-12-09-vereino-operator-usage-statistics.md`.

**To change:** a superseding record approved by the owner.

**Revisit:** when the first pilot club reaches the end of its pilot, or when the Vereino company is founded and invoicing starts.
