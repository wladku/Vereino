---
number: D-057
date: 2026-12-09
owner: Władek Kuć
source: the owner's decision session of 2026-12-09, recorded on epic E42 (#1354) and its spec story #1355
status: confirmed (direction, scope and Enterprise) / open (everything else, settled in the E42 feature spec in the private Enterprise repository)
supersedes: none; an owner exception to point 2 of the Enterprise boundary rule (DD-E09 of the Enterprise package spec), see "Why"
---
# D-057 A register of staff criminal record checks (KRK/RPS), with reminders, in Vereino Enterprise

## Context

- Under the 2023 child-protection law ("ustawa Kamilka") and its standards for the protection of minors, a club checks
  anyone who works with children before letting them start. The check covers the National Criminal Register (KRK) and
  the sex-offender register (RPS). For a foreigner, the check uses the record of their home country or a statement.
- That covers coaches and also volunteers. Today clubs track who was checked, and when, on paper or in a spreadsheet.
  Nothing reminds anyone when a check is due again.
- Vereino already knows who works with children in a club: the coaches and assistants of each group, the drivers of
  parent lifts (D-046) and the duty volunteers (D-051).

## Decision

1. **A register of checks, not of certificates.** Vereino keeps, per person in a staff or volunteer role:
   - the kind of check: KRK, RPS, or the foreign record or statement;
   - the date checked and who checked it;
   - the next check date and a status.

   It **never stores the content or a scan of a certificate**.
2. **Reminders** go to the person and to the club administrator 30 and 14 days before the next check date.
3. **The status shows next to the name** in a team's staff list, so a coordinator sees at a glance who has a valid check.
4. **It is a Vereino Enterprise feature (closed source).** The code and the feature spec live in the private Enterprise
   repository, behind the licence gate. The public repository gets only generic Enterprise hooks, such as an injection
   spot, which any module could use.
5. **The spec comes first.** The new module, its migrations, any new public hook and any new dependency are **Ask
   First**. They wait for the owner's yes on the spec PR.

## Not in it

- Storing the content or a scan of a certificate.
- Requesting a certificate from the registers, or checking the RPS on a person's behalf.
- Legal interpretation (who exactly must be checked, how often, how long a record is kept). Each such point goes to the
  batched lawyer list.

## Why

- Clubs owe the check and must be able to show it, but paper records get lost and nobody is reminded. A register with
  reminders and a status in the staff list makes a missed check visible before a person starts.
- Storing no certificate content keeps the data small. It is still data about criminal convictions (Article 10 of the
  GDPR); whether a "checked" status counts as such data goes to the lawyer list.
- **Enterprise, by the owner's choice.** The Enterprise boundary rule (DD-E09, point 2) keeps a club's legal duties in
  the core. Here the owner makes an exception. The duty itself (to get and check the certificate before a person starts)
  stays with the club, and the club can meet it on paper as it does today. Vereino Enterprise adds only the register,
  the reminders and the status. The core keeps everything it has today (rule 3 holds).

## Not decided here (for the spec)

- Data model, roles and permissions, and statuses.
- The check interval and the reminder rules beyond 30 and 14 days.
- Retention, and what happens when a person leaves or a club leaves Vereino. ⚠ lawyer list.
- The legal basis, and whether the status is Article 10 data. ⚠ lawyer list.
- The public hooks the module needs, and the licence feature id.

## Applied in

- The product brief: row D57.
- Epic E42 (#1354) and its spec story #1355; the feature spec in the private Enterprise repository.

**To change:** a superseding record approved by the owner.

**Revisit:** after the first club keeps its checks in Vereino for a season, or when the lawyer's answers change what
may be stored.
