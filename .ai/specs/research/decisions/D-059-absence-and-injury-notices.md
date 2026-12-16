---
number: D-059
date: 2026-12-09
owner: Władek Kuć
source: the owner's decision session of 2026-12-09, recorded on epic E44 (#1358) and its spec story #1359
status: confirmed (direction, who sees what, no diagnoses, open-source core) / open (who may report, ranges, effect on statistics, notifications, retention and every Ask First item, settled in the E44 spec)
supersedes: none
---
# D-059 Absence and injury notices from guardians, visible in attendance

## Context

- Guardians tell the coach about a missed training or an injury in the group chat (Messenger, WhatsApp) or by phone. The message gets lost among others, and the coach builds the list for the session from memory.
- Vereino already lets a guardian declare one session: for a training the club asks only for absences (`absence_only`, D-022, D-026), for a match it asks for confirmation. A declaration covers one session, carries no reason and ends when the session ends.
- An injured or ill child misses a run of sessions. The guardian has to declare each one again, or writes to the chat instead.
- The coach and the section coordinator need to know who is out and roughly why (injured, ill), not the diagnosis. The coordinator also needs to see who in a group is out with an injury now.
- Attendance feeds the coach's list, the statistics, the SZSP copy view (D-050, where an absence declared before the session counts as "excused") and the grant statement (D-056).

## Decision

1. **A guardian, or an adult member for themselves, reports an absence from the phone** (D-029):
   - for one session, for a range of dates, or "until further notice" with an expected return date that can be left empty;
   - with a category: **injury**, **illness** or **other**, and an optional short note.
2. **No diagnoses and no medical records.** Vereino keeps only the category and the short note. The note is kept minimal: the form tells the guardian not to write medical details. Medical documents, insurance claims and return-to-play clearances stay out.
3. **The coach sees the notice in the attendance list**, before and during the session: the child shows as **excused**, with the category only. The note is visible to the coach and the section coordinator, not to other guardians.
4. **The section coordinator sees the open injuries in a group**: who is out, since when and the expected return.
5. **Attendance counts an excused absence correctly**: an absence covered by a notice made before the session is excused, not a plain absence.
6. **Part of the open-source core** (public `wladku/Vereino`), not Enterprise.
7. **The spec comes first.** New tables, migrations, contracts and dependencies are **Ask First**. They wait for the owner's yes on the spec PR.

## Not in scope

- Medical records, diagnoses, documents, insurance claims, return-to-play clearance.
- Any change to who may declare attendance for a session (the existing declaration policy stays).

## Why

- A notice that covers a range of sessions replaces repeated messages in the group chat. The coach gets one list that already knows who is out, which is the first step to fewer messages in Messenger groups (A01).
- Excused absences that count correctly matter for the SZSP copy (D-050) and for the grant statement (D-056).
- A category without a diagnosis gives the coach what the job needs with the least health data. The same rule shaped the medical certificate (D-038: only the expiry date).
- It builds on attendance that `activities` already holds, so there is no new place to look.

## Not decided here (for the spec)

| Item | Note |
|---|---|
| Who may report | Guardians and adult members are decided. Whether a ward with an own account (from 16, D-022) may report for themselves, and whether the guardian then confirms, is for the spec. |
| Ranges | How long a range may be, and whether "until further notice" ends by itself. |
| Statistics, coach units, SZSP | How an excused absence counts in the attendance statistics, whether it changes the coach's units (D-007) and how it maps in the "Do SZSP" view (D-050). |
| Notifications | Whether and when the coach and the coordinator are notified (in the app, push D-053, e-mail). |
| Health data | A category "injury" or "illness" is health data (GDPR Art. 9). The legal basis, the information to guardians and the note's wording go to the batched lawyer list. ⚠ |
| Retention | How long a notice and its category are kept after the return. ⚠ lawyer list. |
| Several clubs | How a guardian with children in two clubs reports (D-054) and how the clubs stay isolated (D-034). |

## Applied in

- The product brief: row D59, scope.
- Epic E44 (#1358) and its spec story #1359: `.ai/specs/implemented/2026-12-09-vereino-absence-and-injury-notices.md`.

**To change:** a superseding record approved by the owner.

**Revisit:** after the first month of notices at a pilot club, or when a club asks for medical details that this decision keeps out.
