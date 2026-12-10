---
number: D-060
date: 2026-12-09
owner: Władek Kuć
source: the owner's conversation with Claude Code on 2026-12-09, accepted with "tak", recorded on epic E45 (#1388) and its spec story #1389; the owner's answers on #1389 and review on PR #1390 (2026-12-09)
status: confirmed (place, audience, aggregate-only rule, comparison by register status, billing basis in the register; the first version, staging pilots, weekly summary and retention as answered by the owner on #1389 and on PR #1390, 2026-12-09)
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
   - Clubs that are not counted are shown apart, except staging pilots the operator marks: they get the full statistics as their own group.
4. **The billing basis stays in the register.**
   - The register already holds who pays, from when and by which tier.
   - Its monthly export is not in this epic; it comes with invoicing.
   - Invoicing, prices and KSeF stay out (E34; there is no company yet, D-048 §6).

## First version (owner answers on #1389 and owner review on PR #1390, 2026-12-09)

- Per club and per day (stored), shown per day, week and month:
  - accounts that signed in during the last 7 and 30 days, by role (club administrator, coach, guardian, adult participant as its own role), from the platform's last sign-in time;
  - sessions held, and sessions with attendance recorded;
  - events and messages sent;
  - charges issued and charges paid (counts only);
  - active players (from the register's snapshot).
  - Per-module adoption (facilities, payments, outlines, lifts, duties) is not in the first version. Counts are per club only, never per group or section.
- The club's last staff sign-in date and a "gone quiet" flag: no sign-in by a coach or an administrator for **14 days**. The operator gets one e-mail when a quiet spell starts, a reminder every 7 days while the club stays quiet, and one e-mail when it comes back.
- A **weekly summary e-mail every Monday morning** to the operator: every counted club and staging pilot with its status, the 7-day active accounts and their week-over-week trend, sessions held and with attendance, and the quiet flag. Club names and numbers only, produced in the operator scope from the usage rows.
- A list across clubs with a trend per club and filters by register status (phone first), and a club detail with charts over time (the platform's charts, no new dependency).
- **Staging pilots.** Staging and production are separate instances, each with its own operator panel. Today's pilots run on staging (opatkowianka, ks-ola, gwiazda, ks-kacper, olek, proswim), where no club is counted. The operator can mark a not counted register row on a non-production instance as a "staging pilot", with a reason in the audit log. A staging pilot gets the full statistics, the quiet e-mails and a place in the weekly summary, shown as its own group. Marking leaves the register's `counted` flag, dates, reminders and lapse rule untouched, so it does not start a pilot. Other not counted clubs (examples such as `victoria`, test clubs) stay in a "Not counted" tab: no flag, no e-mail, no summary.
- **Retention.** Statistics are kept as long as the club's register row. There is no time-based pruning. Deleting a club does not delete them: they hold no personal data and help the owner understand why a club left.
- **Not in this epic: the billing basis CSV.** The monthly export of who pays comes with invoicing, once the company exists.
- **Access.** Only the owner, through the existing `operator` role and `pilot_register.view`; more operator accounts later by invitation. No new role.
- **Ask First** is pre-approved on #1389 on two conditions: the new tables live only in the operator scope and hold counts only. Personal data, any new dependency or any read of a club's data other than a count returned by a module's DI service comes back to the owner.

## Why

- Reminders and dates (D-048) say when a pilot ends. They do not say whether the club will want to pay. Usage is the earliest signal of that.
- A quiet club found after two weeks can still be helped. Found at the end of the pilot, it is lost. A weekly reminder keeps a quiet club in view; the Monday summary shows every club without opening the panel.
- Comparing pilots with paying clubs shows what "healthy" looks like on this instance.
- The pilots that matter today run on staging; a separate mark gives them statistics without pretending their pilot has started.
- Counts only, written by the club's own job, keep the isolation between clubs (D-034) and data minimisation. The operator account can still open no club.
- Keeping the billing basis in the register avoids a second record of who pays; its export waits for invoicing.

## Settled in the E45 spec

Storage (daily rows, one per club, day and metric), the sign-in source (`last_login_at`), the usage step as the last step of the daily club job, the weekly summary as a scheduled job of the operator organization, the staging pilot columns and action, and the exact metric definitions: `.ai/specs/2026-12-09-vereino-operator-usage-statistics.md`.

## Applied in

- The product brief: row D60, the operator in Target group and stakeholders, and Scope.
- Epic E45 (#1388) and its spec story #1389: `.ai/specs/2026-12-09-vereino-operator-usage-statistics.md`.

**To change:** a superseding record approved by the owner.

**Revisit:** when the first pilot club reaches the end of its pilot, or when the Vereino company is founded and invoicing starts.
