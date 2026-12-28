# Family invitations after the import: invite every family at once, count who joined, remind once

**Date**: 2026-12-19
**Status**: Implemented — Ready for implementation by owner decision of 2026-12-21 on [#1756](https://github.com/wladku/Vereino/issues/1756#issuecomment-7908068084) (spec story #1759, epic E53 #1756), in addition to the reminder decision of 2026-12-19: Ask First items 1–4 approved as specified (Q-FI01, Q-FI04, Q-FI05 included); Q-FI02 and Q-FI03 resolved with the recommended defaults. Q-FI06 stays with the lawyer (E55) and gates only the production enablement of the reminder. Phases 1–3 are built (#1856, #1865, #1866; close-out round 3, #2046).

> Related: #1759 (this story, E53-S01), epic #1756 (E53), gap analysis `.ai/analysis/2026-12-19-gap-analysis.md` section P1 (PR #1752), the consolidated lawyer brief E55 (gap analysis P2). Reused: the personal invitation link spec (`implemented/2026-11-26-vereino-invitation-link-and-qr.md`, REQ-IL02, IL-D02, IL-D03, IL-D04), the people life-cycle spec (`implemented/2026-11-14-vereino-people-life-cycle-and-data-entry.md`, DD-L02, DD-L09), the many-clubs spec (`2026-11-22-vereino-many-clubs-one-instance.md`, DD-M04, DD-M07), the training outlines and medical expiry spec (`2026-11-23-vereino-training-outlines-and-medical-expiry.md`, DD-O04: a reminder sent once through a dispatch key). Code read on `main` at `738761cc3` (the gap analysis references, checked on `db9c98ca8`, still hold): `people/commands/accounts.ts`, `people/services/person-accounts.ts`, `people/services/invitation-links.ts` (`pendingFamilies`, `listPendingFamilies`, `issueInvitationLink`), `people/api/invitations/pending/route.ts`, `people/components/club/ClubInvitationsPage.tsx`, `people/commands/imports.ts`, `people/lib/import-mapping.ts`, `people/lib/club-jobs.ts`, `people/services/medical-reminders.ts`, `people/services/account-limits.ts`, `people/widgets/dashboard/people-needing-attention`, `foundation/services/accounts.ts` (`accountView`, `createAccount`, `resendInvitation`), `foundation/services/dispatch.ts` (`existingKeys`, per-recipient `secrets`), `payments/services/order-links.ts` (a token link mailed by a dispatch), `enrolment/commands/accept.ts`, `club_core/data/entities.ts`, `groups/components/club/ClubGroupPage.tsx`, `packages/core/src/account-policy.ts`. Identifiers: decisions `DD-FI01…`, requirements `REQ-FI01…`, tests `TEST-FI01…`, acceptance `AC-FI01…`, questions `Q-FI01…`. Examples use only the fictional club **KS Victoria**.

## TLDR

After the import, KS Victoria has about 120 families and no guardian accounts. This spec adds three things:

1. **Bulk invitation.** The club administrator in the panel (and, as Q-FI01 approved on 2026-12-21, a coordinator on the phone for the own sections) picks a group, a section or the whole club. A preview shows who will be invited, who cannot be (no e-mail, no birth date, an e-mail shared with another guardian) and who is already invited or joined. **Send** creates each account through the existing `people.persons.create_account` body, so each guardian gets the existing invitation e-mail. Sending twice invites nobody twice.
2. **Joined counter.** For each group it shows joined / invited / not invited yet / no e-mail: on a panel dashboard widget, and on the coach's phone above the pending list (`/club/invitations`) and on the group page.
3. **One reminder.** A daily club job e-mails each guardian once, if their account is still invited 5 days after the invitation (club setting, default 5; owner decision 2026-12-19 on #1759). The e-mail carries a fresh 7-day personal invitation link. "Sent once" is the dispatch idempotency key (the precedent is the medical reminders), and "invited at" is the platform user's `created_at`. Neither needs a migration. The **club setting** is one new `club_core` column, an **Ask First migration** (Q-FI04, approved 2026-12-21); the same migration makes the reminder link's author column nullable (Q-FI05, approved 2026-12-21).

The smallest coherent outcome is phase 1: the administrator invites a whole group or the club from the panel in one action.

## Problem Statement

- The import (`/backend/people/imports`, `people/commands/imports.ts`) creates people, guardianships and group memberships, but no accounts (re-checked on `738761cc3`: the commit never calls `create_account`). An account comes from one of two places:
  - `people.persons.create_account` (`POST /api/people/persons/{id}/account`), one person at a time, administrator only;
  - the acceptance of an application (`enrolment/commands/accept.ts`).

  `people.persons.share_invitation` only hands over a link for an account that already exists.
- For KS Victoria this means about 120 trips to the person page in launch week: open the person, open the account tab, type or confirm the e-mail, create. The gap analysis ranks this as the biggest friction between "the club is created" and "parents use it" (P1, rank 1). Guardians on their phones are the adoption metric, and the stop criterion D61 counts weekly attendance and payments that only signed-in families produce.
- Nobody can see how far adoption has got. The coach's pending list (`GET /api/people/invitations/pending`, `/club/invitations`) lists invited guardians, but it does not show:
  - how many families of the group have joined;
  - who was never invited;
  - who cannot be invited.
- The invitation e-mail's platform link expires after 48 hours (`createAccount` → `auth.users.create`). A parent who missed it has to wait until staff notice and act. Nothing reminds them.

## Overview and Success Measures

- **Primary outcome:** within 14 days of the first bulk invitation of a club, the share of the club's families with at least one joined guardian (same definition as the counter, DD-FI06). The owner set no target; the counter itself is the measurement.
- **Leading indicators:**
  - invitations sent per bulk run (audit context counts);
  - the counter's "joined" share at day 5, before the reminder, and at day 10, after it;
  - the reminder's delivery counts (`foundation_deliveries` of template `people.invitation_reminder`);
  - the number of guardians the preview reports as "no e-mail" or "no birth date". These are data gaps the club fixes in the import sheet.
- **Baseline:** 0 accounts after an import. The pilot clubs' activation within 7 days of a one-by-one invitation is measurable from `auth_users.created_at` / `last_login_at`, but nobody has measured it.
- **Market / product reference:**
  - Spond, TeamSnap and Heja invite a whole team's parents from the roster in one action. They show "joined / invited / not invited" per team and re-send automatically on a schedule (several reminders).
  - Adopted: the roster-wide invite, the three-state count per team and one reminder.
  - Rejected: open join links (D44), repeated reminders (owner decision: one reminder, never repeated) and invitations by SMS.

## Goals

- **REQ-FI01**: The club administrator selects the whole club, one section or one group in the panel and sees a preview before sending, in six categories:
  - will be invited;
  - no e-mail;
  - no birth date;
  - e-mail shared with another guardian;
  - already invited;
  - already joined.

  Before **Send** the administrator can also open the invitation e-mail as a guardian receives it: the sender, the subject and the body in the club's language, with a fictional recipient and an inactive button (#1899). The preview answer of `GET /api/people/invitations/bulk` carries it (`email`), rendered from the same copy and sender as the real e-mail (`memberInvitationCopy`, `clubSenderName` in `foundation/lib/invitation-copy.ts`); reading it creates no account, link or delivery.
- **REQ-FI02**: **Send** creates the account of every guardian in "will be invited", with the existing invitation e-mail, and reports how many were invited and how many failed. A second send of the same selection invites nobody again, and nobody outside the preview is ever invited.
- **REQ-FI03**: A coordinator does the same on the phone for the families of the sections they coordinate, under the reach rule IL-D03. Q-FI01 approved this on 2026-12-21.
- **REQ-FI04**: For each group in the caller's reach, a counter shows the families who have joined, who are invited, who were not invited yet and who have no e-mail. The administrator sees it on a panel dashboard widget. A coach or coordinator sees it on the phone above the pending list and on the group page.
- **REQ-FI05**: A guardian whose account is still invited N days after the invitation gets **one** reminder e-mail with a fresh personal invitation link. N is a club setting, default 5. The reminder is never sent a second time for the same account, whatever happens later.
- **REQ-FI06**: Every bulk run and every reminder is audited without contact data. Everything stays inside one club: a club B id answers like an unknown id (D-034).

## Non-goals

- Inviting adult participants or staff in bulk. The bulk action covers guardians of children who are in a group. Adult participants keep the per-person panel action.
- Creating accounts during the import itself. The import stays as it is. Its result page only links to the bulk invitation (DD-FI09).
- More than one reminder, reminders by SMS or push, or a reminder to guardians who were never invited.
- Reminders to invited accounts outside the pending list: adult participants and guardians whose children are in no group are not reminded (the reminder reads `pendingFamilies` with the club reach, as the coach's list).
- Changing the personal invitation link (7 days) or its page `/club/i/[token]`. (The invitation e-mail's 48-hour platform link was a non-goal until the owner lifted it on 2026-12-27, #2049: the first invitation now carries the 7-day personal link, DD-FI11.)
- Changing the account age policy (`own_account_min_age`, birth date required). The preview only reports the guardians it blocks (Q-FI02 asks whether to relax it).
- A guardian-facing "stop reminders" setting (Q-FI06 gives the working default: none needed for one service message).
- Inviting across clubs, or linking a new account to an account in another club (the guardian account spec's own flow handles that after sign-in).

## Proposed Solution

1. **Eligibility, computed once on the server** (pure function `bulkInvitationPlan` in `people/lib/bulk-invitations.ts`). The input is the participant groups in the caller's reach (the same reads as `listPendingFamilies`). For each guardian it reads the active guardianships of the children in those groups, then their person rows and accounts (`accountView`, DD-L02). Each guardian gets exactly one category, in this order:
   1. `joined`: the account is `active`;
   2. `invited`: the account is `invited`;
   3. `blocked`: the account is `blocked`. Only the count is shown, under "already joined" with a note;
   4. `no_email`: no account and no contact e-mail;
   5. `no_birth_date`: no account, an e-mail, but no birth date (`create_account` would answer 422);
   6. `below_age`: no account and below `own_account_min_age`. This is rare for a guardian, and the preview shows it under "no birth date" with its own reason;
   7. `shared_email`: no account, and the e-mail is also the contact e-mail of another guardian in the plan who sorts earlier by name, or is already the login of a user of the club. Only the first guardian of a shared address is invited;
   8. `to_invite`: everything else.
2. **Preview**: `GET /api/people/invitations/bulk?sectionId=|groupId=` (no parameter means the whole club, administrator only). It answers the counts per category and, for each category, the names (guardian display name, children's first names and groups), with no e-mail or phone. The administrator's page shows the lists. The phone shows only counts and the "will be invited" names.
3. **Send**: `POST /api/people/invitations/bulk` with `{ groupId? | sectionId?, personIds: uuid[] }`, at most 50 ids per call. The command `people.invitations.bulk_invite` recomputes the plan for the selection and invites `personIds ∩ to_invite` (DD-FI02):
   - nobody the caller did not preview is invited;
   - an id that is no longer `to_invite` is reported as `skipped` with its new category.

   Each person goes through the existing `createPersonAccount` body (age policy, desired roles, platform account and invitation e-mail, `people_persons.user_id`, `people.person.account_created`), with the login e-mail taken from the person's contact e-mail. The client sends the "will be invited" ids in chunks of 50 and shows the progress (DD-FI03). The answer per call is `{ invited, failed: [{ personId, code }], skipped: [{ personId, category }] }`.
4. **Counter**: `GET /api/people/invitations/summary?sectionId=|groupId=`, with the same reach as the pending list. It answers one row per group: `{ groupId, groupName, sectionName, families, joined, invited, notInvited, noEmail }`, where a family is one participant of the group (DD-FI06). It is shown:
   - on the panel widget `people.dashboard.familiesJoined`;
   - on top of `/club/invitations`;
   - on the group page next to the existing **Invite families** link.
5. **Reminder**: a new club job `people:invitation-reminders`, daily at 18:00 club time. It runs the job command `people.invitations.remind` in a job context. For each guardian on the club-wide pending list (`pendingFamilies` with the club reach) it checks four conditions:
   - `invitedAt` (the user's `created_at`) is at least N days before today;
   - `invitedAt` is no more than N + 14 days before today (the catch-up window, DD-FI08);
   - N > 0;
   - no dispatch with the key `people:invitation-reminder:{personId}` exists in the organization (`existingKeys`);
   - the guardian holds no live personal invitation link (unrevoked and unexpired) that holds the reminder back. A link that staff handed over recently is not replaced, and a guardian part-way through setting a password does not lose the setup link (`issueInvitationLink` ends it, #1054). The window (N + 14 days) outlives the 7-day link, so the guardian is reminded once the link has died. The unstarted link of the first invitation e-mail (issued within 10 minutes of the account, DD-FI11) does not hold the reminder back, so the reminder still comes on day N.

   When all four hold, the job command does two things in one transaction:
   - it issues a personal invitation link (`issueInvitationLink`, 7 days; earlier links of the person are revoked as before);
   - it enqueues one e-mail dispatch, template `people.invitation_reminder`, to that guardian, with the raw token as a per-recipient secret (the `payments.order_link` pattern) and actor `system`.

   The unique `(organization_id, idempotency_key)` index of `foundation_dispatches` makes the second attempt a no-op even under a race (DD-FI05).
6. **Setting**: `club_core_club_settings.invitation_reminder_days` (`smallint not null default 5`, 0–30, 0 = no reminder). It is edited on `/backend/club/settings` next to `own_account_min_age`. This is an Ask First migration (Q-FI04), approved by the owner on 2026-12-21.

### Design Decisions and Alternatives

| Decision | Rationale | Alternative considered | Why rejected / deferred |
|---|---|---|---|
| DD-FI01 Reuse `createPersonAccount` per guardian, with the guardian's contact e-mail as the login | the existing invitation and its e-mail reach the guardian unchanged (issue scope); one code path for age policy, roles, linking and the event | a new "bulk create users" platform call | duplicates the account invariants; the platform has no bulk invite |
| DD-FI02 The send names the person ids it previewed and the server intersects them with a fresh plan | nobody the administrator did not see is invited; a guardian who joined or was edited between preview and send is skipped, not invited twice | send by selection only (`{ groupId }`) | a guardian added by another administrator between preview and send would be invited unseen |
| DD-FI03 Synchronous chunks of ≤ 50 driven by the client, no background job | each invitation sends one e-mail synchronously (`auth.users.create`); 50 keeps a call well under the request timeout; a closed tab leaves the rest in "will be invited", and the preview shows them again (idempotent by construction) | a queue worker with a platform progress job (the import commit pattern) | a new worker, queue and progress contract for at most a few hundred guardians per club; no gain once the send is idempotent |
| DD-FI04 Bulk limits of their own: at most 1 bulk call at a time per club, and at most 600 invitations per club per hour (`rateLimiterService`). The call takes a **session-level** advisory lock (`pg_try_advisory_lock` on the key `people:bulk-invite:{organizationId}`, on one reserved connection, released in `finally`) before its first person and holds it until its last, so all three transactions of `createPersonAccount` (check, platform account, link) run under it; not acquired → 423 | the per-administrator re-send limit (20/h, IL-D02) would stop a 120-family club; one lock per club stops two administrators from creating the same guardian's account twice (the concurrent create in `createPersonAccount` step 3 would leave an orphan platform user) | reuse the re-send counters | they are sized for one-by-one sends |
| DD-FI05 "Reminded" = a dispatch with the key `people:invitation-reminder:{personId}` exists | the medical reminders and the life-cycle notices already use the dispatch key as the "sent once" marker (DD-L09, DD-O04); no new table or column; the unique index makes it race-safe | a `reminded_at` column on `people_persons` | an Ask First migration for a fact the outbox already holds |
| DD-FI06 A *family* in the counter is one participant (a child) of the group. It is `joined` when at least one active guardian has an active account; `invited` when none is active but one is invited; `not invited` when a guardian has an e-mail and no account; `no e-mail` otherwise. An adult participant without a guardian counts by the own account | the coach thinks in children at training ("whose parents are still missing?"), and two guardians of one child are one family to chase | count guardians | a child with two guardians would count twice, and "joined" would hide the child whose second parent is missing, which does not matter to the coach |
| DD-FI07 "Invited at" is the platform user's `created_at` (`accountView.invitedAt`), already returned by the pending list | no migration (issue point 4); the account is created by the invitation, so the two are the same moment; a re-send does not restart the clock, so a re-sent account is still reminded once, on time | a new `invited_at` column, or the newest `people_invitation_links.created_at` | a migration; the link table holds only links that staff took by hand, and its rows are purged 30 days after they die (`people:purge-import-rows`) |
| DD-FI08 The reminder is sent only while `invitedAt` is between N and N + 14 days ago | at rollout, guardians invited months ago are not suddenly reminded; a club job that missed some nights catches up | no upper bound | the first night after deployment would remind every old invited account of every club |
| DD-FI09 Entry points: a new panel page `/backend/people/invitations`, linked from the import's committed result, the dashboard widget and the people list | the administrator arrives there straight after the import | a bulk row action on the people list `DataTable` | the list selects persons, not families, and has no preview of who cannot be invited |
| DD-FI10 The reminder carries a fresh personal invitation link (`/club/i/{token}`, 7 days), not the platform re-send link | the re-send link (`resendInvitation`) expires after 60 minutes, which is useless in an e-mail read the next evening; the personal link page shows the club and leads to the same activation | `resendInvitation` | 60-minute link; its e-mail says "sent again by your club", which is not true of an automatic reminder |
| DD-FI11 The first invitation e-mail carries a fresh 7-day personal invitation link too (owner decision of 2026-12-27, #2049; gap analysis round 3, P32): `people.persons.create_account` (the panel action, a bulk send, an accepted application) issues it with the link of the account to the person (`issueInvitationLink`) and sends the club's e-mail through `sendMemberInvitation`; `createAccount` itself sends no e-mail. The reminder ignores that link while it is unstarted (`liveLinkHoldsReminder`) | the 48-hour platform link died on day 2 and the reminder came on day 5, so a guardian who read the e-mail on day 3 had a dead link; the re-send, a changed login e-mail and the reminder already carried the 7-day link (#1884, #1906, #1866) | keep the platform's 48-hour `/reset/` link | a dead link for three days of the first week of every family; the longer life is the same security choice already approved for the personal link (Q-IL02). The club administrator's and the operator's own invitations keep their 48 hours |

## Domain Vocabulary and Business Rules

| Term / invariant | Precise meaning or rule | Source of truth | Failure behavior |
|---|---|---|---|
| Selection | the whole club (administrator only), one section or one group; resolved to the live participant groups in the caller's reach (`pendingListReads`, `groupInReach`) | `groups` membership through `people.membershipContribution` | a section or group outside the reach answers an empty plan (as the pending list); a malformed id answers 400 |
| Plan guardian | an active guardian (`personActive`) holding an active guardianship today of an active child who is a participant in a selected group | people guardianships + groups | — |
| Category | exactly one of `joined`, `invited`, `blocked`, `no_email`, `no_birth_date`, `below_age`, `shared_email`, `to_invite`, decided in the order of *Proposed Solution* 1 | `bulkInvitationPlan` (pure, `people/lib`) | — |
| Contact e-mail | `people_persons.email` (encrypted, read decrypted in memory); compared case-insensitively after trimming | people | invalid address → `no_email` |
| Invited at | `auth_users.created_at` of the guardian's user (DD-FI07) | platform `User` | no user → not invited |
| Reminder due | account `invited`, `invitationReminderDays` = N > 0, `today − (N + 14) ≤ invitedAt date ≤ today − N` in the club's time zone, no dispatch with the key | people + foundation dispatch | a failure of one guardian is counted and retried by the next run (inside the window) |
| Sent once | the dispatch key `people:invitation-reminder:{personId}` exists in the organization; never deleted while the club exists | `foundation_dispatches` | unique index refuses a second insert → no second e-mail |
| Family (counter) | DD-FI06 | groups + people + platform `User` | — |

## Users, Permissions, and Scope

| Actor | Allowed outcomes | Scope rule | Required feature IDs |
|---|---|---|---|
| Club administrator (desktop) | preview and send for the whole club, a section or a group; the counter widget; the reminder setting | own club | `people.accounts.manage` (preview, send, page), `people.invitations.share` (summary), `club_core.manage` (setting; the existing settings page feature) |
| Coordinator (phone) | the counter for the own sections' groups; **with Q-FI01 approved**, preview and send for the own sections' families | coordinator section grant; per guardian the IL-D03 rule: every active ward in the own sections, no staff role | `people.invitations.share` (counter); new `people.invitations.bulk` (send, granted to `coordinator` only with Q-FI01) |
| Coach (phone) | the counter for the coached groups | coach group grant, IL-D03 | `people.invitations.share` |
| Guardian | receives the invitation and at most one reminder; activates from either | — | none |
| Club job (system) | send due reminders of its own club | the club job sweep's claim proves the scope (`clubJobWorker`, AC-G05) | `system_job` grant of a job context |
| Anyone else | nothing; 403 without the feature, 404 (or an empty plan) outside the reach | — | — |

`tenantId` and `organizationId` always come from `commandContextForRequest` / `trustedScopeOf`, or from the job context. No route or job reads a scope from the request body. No system-scope operation is added.

## Reuse and Ownership Map

| Capability | Reuse / extend / app-own | Existing module or new module | Integration seam | Why |
|---|---|---|---|---|
| Account creation + invitation e-mail | reuse | `people/services/person-accounts.ts` (`createPersonAccount`) → `foundation` `createAccount` → platform `auth.users.create` | function call; its check step accepts a typed `coordinator` acting role besides `club_admin`, and for that role re-checks IL-D03 (`shareSubjectOf` + `shareActingRole`) for the person inside the same check transaction; no skip flag | one path for the account invariants |
| Reach of coach / coordinator | reuse | `people/lib/invitation-links.ts` (`shareReach`, `shareActingRole`), `services/invitation-links.ts` (`pendingListReads`, `groupInReach`, `shareSubjectOf`) | function call | the same families as the pending list |
| Account state, invited at | reuse | `foundation` `accountView` (DD-L02) | foundation public helper | never stored |
| Personal invitation link | reuse | `issueInvitationLink`, `/club/i/[token]` | function call | 7-day link with the club's page |
| Reminder e-mail, "sent once" | reuse | `foundation` dispatch (`enqueue`, `publish`, `existingKeys`, per-recipient `secrets`) | DI `foundationDispatch` | as `people.medical_expiring` and `payments.order_link` |
| Daily schedule | reuse | foundation club job sweep (`PEOPLE_CLUB_JOBS`, `clubJobWorker`) | new key in `people/lib/club-jobs.ts` | DD-M04 |
| Rate limit | reuse | platform `rateLimiterService` through `people/services/account-limits.ts` | function call | as IL-D02 |
| Reminder delay setting | extend | `club_core` settings (`club_core_club_settings`, settings page) | new column + `clubSettings` read in `people/services/club-clock.ts` | club settings live there |
| Dashboard widget | app-own | `people/widgets/dashboard/families-joined` | platform dashboard widget | as `people-needing-attention` |

## Architecture and Data Flow

```text
administrator /backend/people/invitations ── GET  /api/people/invitations/bulk?groupId  → bulkInvitationPlan → preview
                                          └─ POST /api/people/invitations/bulk {personIds≤50} (client loops chunks)
                                               → rate limit + club lock → people.invitations.bulk_invite
                                               → per person: createPersonAccount (auth.users.create + invitation e-mail)
                                               → people.person.account_created; audit per person + one bulk entry (counts)
coach / coordinator /club/invitations, /club/groups/[id] ── GET /api/people/invitations/summary → counter per group
admin dashboard widget people.dashboard.familiesJoined ──── GET /api/people/invitations/summary
club job people:invitation-reminders (daily 18:00 club time) → people.invitations.remind (job context)
   → pendingFamilies(club reach) → due by invitedAt and setting → existingKeys
   → tx: issueInvitationLink + dispatch.enqueue(template people.invitation_reminder, key, secret token) → publish
   → dispatch worker → e-mail with https://{club}/club/i/{token}
```

- **Module boundaries:** all new code lives in `people`, which owns persons, guardianships, accounts and invitations. `club_core` gains one settings column and its form field. `foundation` is used only through its public helpers. `groups` is read only through the existing `people.membershipContribution` seam.
- **Extension points:**
  - the dashboard widget;
  - the group page's existing **Invite families** link, which gets the counter as its subtitle through the same `people.invitations.share` check (`ClubGroupPage.tsx`);
  - the import result page links to the new page.
- **Alternatives considered:** DD-FI03 (queue worker), DD-FI09 (bulk row action), DD-FI05 and DD-FI07 (new columns).
- **Compatibility:** every route, the command, the job key, the feature, the e-mail template and the setting are additive. `POST /api/people/persons/{id}/account`, `GET /api/people/invitations/pending`, the invitation e-mail and `/club/i/[token]` are unchanged. `createPersonAccount` keeps its behaviour for its two callers; the bulk command passes the allowed grants (`club_admin`, or `coordinator` with the IL-D03 re-check).

## User Journeys

### Journey J-FI01: Administrator invites every family after the import

1. Monika, the administrator of KS Victoria, commits the import. The result page says "Families imported: 118 — **Invite families**".
2. `/backend/people/invitations` opens with "Whole club" selected. The preview shows:
   - Will be invited: 96
   - No e-mail: 11
   - No birth date: 7
   - Shared e-mail: 4
   - Already invited: 0
   - Already joined: 2

   Each category is a tab with names and children (`DataTable`).
3. She clicks **Send 96 invitations** and confirms in a dialog ("96 guardians get an invitation e-mail now. A reminder follows once after 5 days to those who have not joined."). A progress bar advances per chunk of 50. The result reads "96 invited, 0 failed".
4. Failure cases:
   - the network fails mid-way: the bar stops with **Try again**. A retry previews again, and the invited ones are now in "Already invited";
   - 429: "Too many invitations this hour; try again in N minutes";
   - 423 (`bulk_invitation_running`, another administrator is sending): "Another invitation is being sent; try again in a moment";
   - a person who failed (for example an `email_taken` login): listed with the reason, and the rest are not affected.
5. The "No e-mail" and "No birth date" tabs link each guardian to the person page, so the administrator can fill in the data and come back.

### Journey J-FI02: Coach checks who joined, at training

1. Tomasz coaches "Orliki 2016". The group page shows **Invite families · 14 of 18 joined**. He taps it.
2. `/club/invitations?groupId=…` shows the counter card: Joined 14 · Invited 3 · Not invited 0 · No e-mail 1. Below it is the existing pending list. He taps a parent and shows the QR code (the existing sheet).
3. The "No e-mail" number explains why one family is missing from the list. The coach tells the parent to give the club an e-mail address.

### Journey J-FI03: Coordinator invites a section (only with Q-FI01)

1. Agnieszka coordinates the football section. On `/club/invitations` she picks the section and taps **Invite families (12)**. A bottom sheet shows the counts and the twelve names, with **Send**.
2. The result: "12 invited". Guardians whose ward is also in another section, or who hold a staff role, never appear (IL-D03). They are the administrator's.

### Journey J-FI04: Guardian gets the reminder

1. Five days after the invitation, Paweł has not set a password. At 18:00 the club job sends "KS Victoria is waiting for you in Vereino". The e-mail holds one button, **Set your password** → `https://ks-victoria…/club/i/{token}` (7 days). It also says "This is the only reminder we send".
2. He opens it and sets the password. The counter shows the family as joined. No further reminder is ever sent to this person, even if the club changes N or creates a new account for him after a departure (the key is the person's id).

## UI and Interaction Contracts

| Surface / route | Purpose and primary actions | Data source / mutations | Closest installed reference | Canonical shell / components | Required states | Requirement IDs |
|---|---|---|---|---|---|---|
| `/backend/people/invitations` (new) | pick the selection, preview by category, send in chunks, see the result | `GET`/`POST /api/people/invitations/bulk` | `/backend/people/imports/[id]` (preview with categories, then commit) and `.ai/guides/backend-ui.md` | `Page`, `PageBody`, `Tabs` + `TabsContent`, `DataTable` per category, `Button`, confirm dialog, `Progress`, `ErrorMessage` | loading, empty ("Every family is invited or joined"), error with retry, 429/423 messages, partial failure list, permission denied | REQ-FI01, REQ-FI02 |
| Import result `/backend/people/imports/[id]` (changed) | link **Invite families** once committed | — | itself | `Button` as link | shown only with `people.accounts.manage` | REQ-FI01 |
| Dashboard widget `people.dashboard.familiesJoined` (new) | per-group counts, click-through to the page with the group selected | `GET /api/people/invitations/summary` | `people.dashboard.peopleNeedingAttention` | `lazyDashboardWidget`, shared list rows, `StatusBadge` status variants (not `brand`) | loading, empty ("No groups yet"), error, refresh | REQ-FI04 |
| `/club/invitations` (changed) | counter card above the pending list; with Q-FI01 a coordinator's **Invite families (n)** sheet | `GET /api/people/invitations/summary`, `GET`/`POST /api/people/invitations/bulk` | itself (`ClubInvitationsPage.tsx`) | `ClubFrame`, `MemberSkeleton`, Tailwind cards, bottom sheet dialog | loading, empty, error with retry; 375 px single column | REQ-FI03, REQ-FI04 |
| `/club/groups/[id]` (changed) | "n of m joined" next to **Invite families** | `GET /api/people/invitations/summary?groupId=` | itself (`ClubGroupPage.tsx`) | existing link row | hidden while loading or on any error; no 403 reaches react-query (the read runs only when `people.invitations.share` is held, as the link) | REQ-FI04 |
| `/backend/club/settings` (changed, phase 3) | number field "Reminder to families who have not joined (days, 0 = none)" | existing settings route + new field | itself | `CrudForm` field | validation 0–30, conflict 409 as today | REQ-FI05 |

### UI architecture

| Role | Navigation groups in order | Dashboard / injected widgets | Login-to-primary-task flow |
|---|---|---|---|
| Administrator | People → People, Imports, **Invitations** (new, after Imports) | `people.dashboard.familiesJoined` | dashboard → widget row → page with the group → **Send** (3 clicks) |
| Coordinator | `/club` menu unchanged; Invitations already listed with `people.invitations.share` | counter card | Today → Invitations → **Invite families** → **Send** (with Q-FI01) |
| Coach | unchanged | counter on the group page and on Invitations | group page → Invite families → counter + list |

| Surface / widget | Empty state guidance and action | Responsive behavior | Keyboard / focus behavior |
|---|---|---|---|
| Bulk page | "Every family in this selection is invited or has joined." + link to the dashboard | desktop first; tabs wrap; tables scroll horizontally at 375 px | selection → tabs → Send; the dialog traps focus; the progress is announced in an `aria-live="polite"` region; focus moves to the result summary |
| Counter card | "No families in your groups yet" | single column, four numbers in a 2×2 grid at 375 px | numbers are text, not buttons; one heading |
| Coordinator sheet | "Nobody to invite in this section" | full-height sheet at 375 px | Send is the last focusable; Escape closes |

- **Localization:** new keys under `people.invitations.bulk.*`, `people.invitations.summary.*` and `people.invitations.reminder.*` (e-mail), plus `club_core.settings.invitationReminderDays.*`, in `en.json` and `pl.json`. The club vocabulary applies to "group" and "section" (`useClubVocabularyT`).
- **Design-system and theming:** shared primitives and semantic tokens only. Counts use status variants (`success` joined, `warning` invited, `neutral` not invited, `error` no e-mail); never `brand` (lesson `tag-brand-variant-low-contrast`). Every page is checked in light and dark mode. `Tabs` content sits inside `TabsContent` (lesson `tabs-without-tabscontent-fail-axe`).

## Data Models

No new table. Two facts are read from rows that already exist:

- **Invited at:** `auth_users.created_at` (DD-FI07).
- **Reminded:** `foundation_dispatches` row with `idempotency_key = 'people:invitation-reminder:{personId}'` (DD-FI05). Its `source_module` = `people`, `source_type` = `people:invitation_reminder` and `source_id` = the guardian's person id. The deliveries carry the raw token in `secret_params`, which is wiped at the final state (foundation dispatch DD-M04).

One column, phase 3, **Ask First migration (Q-FI04, approved 2026-12-21)**:

### `club_core_club_settings`

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `invitation_reminder_days` | `smallint not null default 5` | row per club (existing scope) | no | 0–30 (zod in `club_core/data/validators.ts`); 0 = no reminder; read by `clubSettings` in `people/services/club-clock.ts` |

The migration is additive and needs no backfill, because the default applies to existing rows. Its down migration drops the column. The `people_invitation_links` rows issued by the reminder follow the existing purge (30 days after they die). With Q-FI05, the same migration makes `people_invitation_links.created_by_user_id` nullable (null = issued by the reminder job); its down migration first sets the nulls to the person's `user_id`.

## API, Command, and Error Contracts

| Method / command | Path / ID | Auth and feature gate | Input | Success response / event | Errors and concurrency | Requirement IDs |
|---|---|---|---|---|---|---|
| `GET` | `/api/people/invitations/bulk` (new, **Ask First: new route**) | auth + `people.accounts.manage`; or `people.invitations.bulk` (coordinator, Q-FI01) | query `groupId?` \| `sectionId?` (none = whole club; administrator only) | `{ selection, counts: { toInvite, invited, joined, blocked, noEmail, noBirthDate, belowAge, sharedEmail }, items: { [category]: [{ personId, displayName, children: [{ firstName, groupName }] }] } }`; names only | 400 bad query; 403 no feature; a coordinator without a section, or a section/group outside the reach → empty plan | REQ-FI01, REQ-FI03 |
| `POST` | `/api/people/invitations/bulk` (new, **Ask First**) | same | `{ groupId? \| sectionId?, personIds: uuid[1..50] }` | 200 `{ invited, failed: [{ personId, code }], skipped: [{ personId, category }] }`; per invited person `people.person.account_created` (existing) | 400; 403; 423 `bulk_invitation_running` (club lock held); 429 `rate_limited` + `retryAfterSeconds`; per-person failures (`email_taken`, `invite_email_failed`, `account_age_below_threshold`) are reported in `failed`, never as the call's status | REQ-FI02, REQ-FI03 |
| command | `people.invitations.bulk_invite` (new, **Ask First: new command**) | session; `club_admin` grant (whole club / any selection) or, with Q-FI01, `coordinator` with IL-D03 per guardian | as the `POST` | as the `POST`; not undoable (e-mails sent); `buildLog`: counts and selection kind only, `replayable: false` (no e-mail in the payload; lesson `command-input-with-secrets-is-not-replayable`); each person also gets the existing `people.audit.persons.create_account` entry with context `{ bulk: true }` | concurrency: the session-level club lock of DD-FI04 for the whole call (not a transaction lock: `createPersonAccount` runs three transactions) plus the existing person row lock; a person already linked is `skipped` (`joined`/`invited`) | REQ-FI02, REQ-FI06 |
| `GET` | `/api/people/invitations/summary` (new, **Ask First: new route**) | auth + `people.invitations.share` | query `groupId?` \| `sectionId?` | `{ items: [{ groupId, groupName, sectionName, families, joined, invited, notInvited, noEmail }], total, page, pageSize, totalPages }` | 400; outside the reach → empty `items` | REQ-FI04 |
| command | `people.invitations.remind` (new, job only) | job context (`system_job`) | `{ dryRun?: boolean }` | counts `{ reminded, skippedSent, skippedOutsideWindow, failed }`; not undoable; log counts only | a guardian's failure is counted and retried next night within the window | REQ-FI05, REQ-FI06 |
| e-mail template | `people.invitation_reminder` (new) | dispatch | params `{ clubName }`; secret `{ token }` | one e-mail, CTA to `/club/i/{token}` on the club's address | delivery failure → `failed` delivery; the key stays used (no second reminder, DD-FI05) | REQ-FI05 |

Both routes are custom guarded routes (not `makeCrudRoute`) with per-method `metadata` and `openApi`. List-shaped answers follow S6.4. The new error codes `bulk_invitation_running` and `bulk_invitation_too_many_ids` go to `people/lib/error-codes.ts`. Every new route gets its cross-club probes in `packages/app/.ai/qa/tests/_fixtures/isolation/inventory/people.json`: a club B group or section id answers an empty plan or summary, and a club B person id in `personIds` is `skipped`, never invited.

## Events, Jobs, Notifications, and Cross-Module Flows

| Trigger | Producer | Consumer | Side effect | Retry / idempotency / audit behavior |
|---|---|---|---|---|
| `POST /api/people/invitations/bulk` | administrator / coordinator | `people.invitations.bulk_invite` | accounts created; platform invitation e-mails; `people.person.account_created` per person (existing subscribers, such as the role sync and the pilot register usage, run as today) | idempotent by category; a client retry re-sends only `to_invite` ids |
| club job `people:invitation-reminders`, daily 18:00 club time (**Ask First: new club job key**) | foundation club job sweep | `people/workers/invitation-reminders.ts` → `people.invitations.remind` | personal link issued + reminder dispatch | key `people:invitation-reminder:{personId}`; dry run counts only; one guardian per transaction |
| dispatch worker | foundation | e-mail provider | the reminder e-mail | existing retries; final state wipes the address and the secret |

The new job key raises `SWEEP_SCHEDULES` (38 → 39) and adds `people:invitation-reminders` to `CLUB_JOBS` in `packages/app/.ai/qa/tests/foundation/ISSUE-629-retire-club-schedules.spec.ts` in the same PR (AGENTS.md rule).

## Security, Privacy, and Compliance

- **Authorization:**
  - feature gates plus the scope grant inside the command (`club_admin`, or `coordinator` with IL-D03 per guardian); no role-name checks;
  - a coach never sends (no `people.invitations.bulk`, and the command refuses the `coach` grant);
  - the administrator alone may pick the whole club.
- **Tenant isolation:** the scope comes from the session or the job claim. The plan reads only rows of that tenant and organization. Ids in the body are intersected with the plan, so a foreign id is skipped like an unknown one (D-034). The isolation inventory probes cover both routes.
- **Sensitive data:**
  - previews and the summary return names and children's first names only (as the pending list), never e-mails or phone numbers;
  - the contact e-mail is decrypted in memory only;
  - the bulk audit entry holds counts, not e-mails (`replayable: false`);
  - the reminder's raw token exists only in the delivery's `secret_params` until the final state (as `payments.order_link`).
- **Abuse and failure modes:**
  - mass mailing is bounded by DD-FI04 (600 per club per hour, one call at a time);
  - a forged `personIds` list cannot widen the plan;
  - a race of two administrators is serialised by the club lock;
  - a guardian whose e-mail belongs to another guardian is not invited twice (`shared_email`).
- **Legal (⚠ lawyer line for the batched list, E55):**
  - *Basis of the invitation:* the invitation e-mail to every imported guardian rests on the club's membership relation (art. 6(1)(b) GDPR, ROPA A1 "Membership register" and A4 "Communication: e-mail notices and personal links"). The guardian acts for a member child, and the account is the tool the club offers to run that relation. *Working default:* no consent needed; the club's privacy notice already covers A4.
  - *Reminder opt-out:* the reminder is one service message within the same relation, not commercial information, so no opt-out is offered. The text says it is the only reminder, and the club can switch reminders off (N = 0). *Working default:* no opt-out.
  - *For the lawyer:* (a) does a single automatic reminder need an opt-out link or a mention in the privacy notice; (b) is art. 6(1)(b) right for a guardian whose child the club imported from an older register without a fresh membership declaration?

  The line goes into the consolidated lawyer brief (E55). It blocks the production enablement of the reminder (phase 3), not the build or staging.

## Integration Coverage

| Test ID | Level | Setup / fixture | Actions | Assertions | Requirement IDs |
|---|---|---|---|---|---|
| TEST-FI01 | integration (API) | KS Victoria: one section, two groups, 6 children; guardians: 2 with an e-mail, 1 without, 1 without a birth date, 2 sharing one e-mail, 1 already active | `GET /bulk` (whole club), then `POST /bulk` with the `toInvite` ids | counts per category exact; 3 accounts created; captured invitation e-mails to 3 addresses; `people.person.account_created` ×3; second `POST` with the same ids → `invited: 0`, all `skipped` as `invited` | REQ-FI01, REQ-FI02 |
| TEST-FI02 | security | as TEST-FI01 + club B with its own group and guardian | `GET /bulk?groupId={B group}`; `POST /bulk` with a club B person id; coach and member tokens on `GET`/`POST /bulk` | empty plan; B id `skipped`, nothing created in either club; 403 for coach and member | REQ-FI06 |
| TEST-FI03 | integration (API) | 60 `toInvite` guardians | two `POST` chunks (50 + 10); a third call with 51 ids; a concurrent call while the lock is held | 60 invited; 400 `bulk_invitation_too_many_ids`; 423 `bulk_invitation_running` | REQ-FI02 |
| TEST-FI04 | UI (Playwright) | as TEST-FI01, administrator | `/backend/people/invitations`: tabs, Send, confirm dialog, progress, result; axe; 375 px; both locales; dark mode | counts in the tabs; result "3 invited"; empty state after a second preview; no console errors | REQ-FI01, REQ-FI02 |
| TEST-FI05 | integration (API) | coach of group 1, coordinator of the section, administrator; mixed account states | `GET /summary` as each | per-group numbers per DD-FI06; the coach sees only group 1; club B group id → empty | REQ-FI04, REQ-FI06 |
| TEST-FI06 | UI (Playwright) | as TEST-FI05 | dashboard widget; `/club/invitations` counter at 375 px; group page "n of m joined"; ISSUE-483 rule: no 403/404 on Today or the group page for a member | values shown; widget click-through selects the group | REQ-FI04 |
| TEST-FI07 | integration (job) | guardians invited 4, 5, 19 and 20 days ago (user `created_at` set by the fixture); one already reminded (existing dispatch key) | run `people.invitations.remind` twice through the job CLI | exactly the 5- and 19-day guardians get one e-mail each, with a working `/club/i/{token}` link; second run sends nothing; with the setting 0 nothing is sent (phase 3 setting) | REQ-FI05 |
| TEST-FI08 | integration | coordinator with section A; guardian with wards in A and B; guardian who is a coach | `GET`/`POST /bulk?sectionId=A` (only with Q-FI01) | both excluded from the plan; ids sent anyway → `skipped` | REQ-FI03 |
| ISSUE-629 | integration (existing) | — | set up a club | `SWEEP_SCHEDULES` 39 and `CLUB_JOBS` with the new key | REQ-FI05 |
| ISSUE-628 | integration (existing) | isolation inventory | probes of both new routes | club B ids answer like unknown ids | REQ-FI06 |

The plan reads the guardians' users in one query per call (as `activeAccountUserIds` does), not one `accountView` per guardian, so a club of a few hundred families is one read of persons, guardianships and users.

Pure logic (`bulkInvitationPlan`, the family counter, the reminder due rule, the chunker) is covered by unit tests at 100 % in `people/lib/__tests__`.

## Implementation Phases

### Phase 1: Administrator invites every family from the panel

- **Depends on:** Q-FI02 and Q-FI03 resolved with the recommended defaults and the Ask First approval of the two bulk routes and the command (all 2026-12-21).
- **Outcome:** after an import, the administrator invites a whole club, section or group in one action with a preview.
- **Why this order / value delivered:** this removes the 120-click launch week, which is the core of the gap. The counter and the reminder are only useful once many invitations exist.
- **Deliverables:**
  - `people/lib/bulk-invitations.ts` (plan, chunking);
  - `people.invitations.bulk_invite`;
  - `GET`/`POST /api/people/invitations/bulk`;
  - the allowed-grants parameter of `createPersonAccount`;
  - limits and the club lock;
  - the page `/backend/people/invitations` and its menu item;
  - the import result link;
  - i18n en/pl;
  - isolation inventory and seed.
- **Independent slices / estimated commits:** plan logic + unit tests; command + routes + isolation inventory; page + i18n. That is one PR.
- **Requirements closed:** REQ-FI01, REQ-FI02, REQ-FI06 (bulk part).
- **Tests:** TEST-FI01, TEST-FI02, TEST-FI03, TEST-FI04, ISSUE-628 (probes of the bulk routes).
- **Validation:** `yarn generate`, `yarn verify`, `yarn test:integration:vereino --filter <TEST id>` for each.
- **Exit gate:** on a fresh test club, an import followed by **Send** invites every guardian with an e-mail and a birth date exactly once. The page passes axe in light and dark mode and at 375 px.

### Phase 2: Joined counter (and the coordinator on the phone)

- **Depends on:** Phase 1 exit gate; Q-FI01 (approved 2026-12-21) for the coordinator slice.
- **Outcome:** staff see per group how many families have joined, and a coordinator can invite the own sections from the phone.
- **Why this order / value delivered:** the coach chases the rest at training, and the club sees adoption before and after the reminder.
- **Deliverables:**
  - `GET /api/people/invitations/summary`;
  - the counter logic in `people/lib`;
  - the widget `people.dashboard.familiesJoined`;
  - the counter card on `/club/invitations`;
  - the group page subtitle;
  - with Q-FI01: the feature `people.invitations.bulk` granted to `coordinator` (setup + `yarn mercato foundation sync-role-acls-if-changed`) and the coordinator sheet.
- **Independent slices / estimated commits:** summary route + widget; phone surfaces; coordinator slice. That is one PR, or two if Q-FI01 is answered late.
- **Requirements closed:** REQ-FI04, REQ-FI03 (with Q-FI01).
- **Tests:** TEST-FI05, TEST-FI06, TEST-FI08, ISSUE-628 (probes of the summary route).
- **Validation:** as phase 1. Grep `packages/app/.ai/qa/tests` for the group page and Invitations testids and update the older tests (lesson `changed-ui-contract-search-older-tests-for-testid`).
- **Exit gate:** the counts match DD-FI06 for the coach, the coordinator and the administrator. No 403 reaches react-query on member pages.

### Phase 3: One reminder after N days

- **Separately approvable:** phase 3 needs nothing from phase 2 and has its own Ask First items and lawyer gate; the decision session may approve or defer it on its own.
- **Depends on:** Phase 1 exit gate; the Ask First approval of the job key and of the migration (Q-FI04, Q-FI05; all approved 2026-12-21); the E55 lawyer line (Q-FI06) before production enablement only.
- **Outcome:** guardians who have not joined after 5 days get one reminder with a working 7-day link, and never a second one.
- **Why this order / value delivered:** the owner-confirmed reminder (2026-12-19) lifts activation without staff effort, and it needs the bulk invitation to have a population.
- **Deliverables:**
  - the job key in `people/lib/club-jobs.ts`;
  - the worker `people/workers/invitation-reminders.ts`;
  - the job command `people.invitations.remind` and its CLI twin for a dry run (`yarn mercato people invitation-reminders --tenant --org [--dry-run]`);
  - the template `people.invitation_reminder` (en/pl);
  - the ISSUE-629 counts;
  - with Q-FI04: the migration (`yarn db:generate`, reviewed, not applied by the agent), the settings field, the validator and the `clubSettings` read.
- **Independent slices / estimated commits:** due rule + unit tests; job + template + ISSUE-629; setting (migration). That is one PR, or two if the migration waits.
- **Requirements closed:** REQ-FI05, REQ-FI06 (reminder part).
- **Tests:** TEST-FI07, ISSUE-629.
- **Validation:** as phase 1, plus `yarn db:generate` (review only) for the setting.
- **Exit gate:** two job runs on the fixture send exactly one reminder per due guardian, and the link in the captured e-mail activates the account.

## Requirement Traceability

| Requirement | Journey / surface | Data/API/event contracts | Phase | Tests | Acceptance criterion |
|---|---|---|---|---|---|
| REQ-FI01 | J-FI01, `/backend/people/invitations`, import result | `GET /api/people/invitations/bulk` | 1 | TEST-FI01, TEST-FI04 | AC-FI01 |
| REQ-FI02 | J-FI01 | `POST /api/people/invitations/bulk`, `people.invitations.bulk_invite`, `people.person.account_created` | 1 | TEST-FI01, TEST-FI03, TEST-FI04 | AC-FI02, AC-FI03 |
| REQ-FI03 | J-FI03, `/club/invitations` | bulk routes with `people.invitations.bulk` | 2 (Q-FI01) | TEST-FI08 | AC-FI04 |
| REQ-FI04 | J-FI02, widget, `/club/invitations`, `/club/groups/[id]` | `GET /api/people/invitations/summary` | 2 | TEST-FI05, TEST-FI06 | AC-FI05 |
| REQ-FI05 | J-FI04, `/backend/club/settings` | job `people:invitation-reminders`, `people.invitations.remind`, template `people.invitation_reminder`, `invitation_reminder_days` | 3 | TEST-FI07, ISSUE-629 | AC-FI06 |
| REQ-FI06 | all | isolation inventory, audit entries | 1, 2, 3 | TEST-FI02, TEST-FI05, ISSUE-628 | AC-FI07 |

## Rollout, Migration, and Rollback

- **Phases 1 and 2:** additive routes, a command, a feature, a page and a widget. No migration. To roll back, revert the PR. Accounts already created stay as they are, as with any `create_account`.
- **Phase 3:** the job key is registered by `set-up-club` and the sweep (DD-M04). A rollback retires the schedule (`foundation retire-club-schedules` as documented in the many-clubs runbook) and reverts the code. Dispatches already sent stay as the record. The setting's migration is generated and reviewed in the PR, and the owner applies it (never the agent). Its down migration drops the column.
- **Production:** the reminder stays inactive in production until the E55 lawyer line is answered, through an environment switch `VEREINO_INVITATION_REMINDERS` (off unless `on`; the job then counts and sends nothing). The club setting keeps the owner's default of 5. Staging runs it from day one with KS Victoria.
- **Observability:** the job logs its counts per club, the bulk audit entries carry counts, and `foundation_deliveries` show the reminder outcomes.

## Risks and Tradeoffs

| Risk / tradeoff | Impact | Mitigation / detection | Residual risk |
|---|---|---|---|
| Import sheets rarely hold guardians' birth dates, so many guardians land in "no birth date" | the bulk action invites few families | the preview names them; Q-FI02 offers the guardian rule; the import already maps `guardian1.birthDate` | high until Q-FI02 is decided |
| Two guardians share one family e-mail | the second account cannot be created (login unique per club) | the `shared_email` category; the second guardian is told to give their own address | the second parent joins later |
| A wrong or old e-mail in the import | the invitation bounces; the reminder bounces too | delivery `failed` counts; the counter keeps the family "invited"; the coach chases at training with the QR code | accepted |
| Two administrators send at once | duplicate platform user / orphan (concurrent create) | the club advisory lock (423) and the person row lock | none |
| The reminder revokes a personal link a coach just shared | that QR stops working | the reminder link is newer and works; the coach's sheet already says a new link replaces the old one | a confused parent once |
| A first nightly run after deployment reminds old accounts | unexpected e-mails | the N + 14 days window (DD-FI08) | none |
| The request runs long with 50 synchronous e-mails | timeout | chunks of 50; client retry is idempotent | slow mail provider → smaller chunk constant |
| Legal basis questioned | reminder disabled in production | E55 line; production switch | build continues |

## Acceptance Criteria

- [x] **AC-FI01**: The administrator of KS Victoria previews the whole club, a section and a group, and sees counts and names per category that match the fixture exactly. No e-mail or phone appears in any answer. — evidence: #1856; `people/TEST-FI01-bulk-invitation` (whole club, section and group; no contact data in any answer), `TEST-FI04-bulk-invitation-page`.
- [x] **AC-FI02**: **Send** creates one account and one invitation e-mail per "will be invited" guardian, and nothing for anyone else. — evidence: #1856; `people/TEST-FI01-bulk-invitation`, `TEST-FI03-bulk-invitation-chunks`, `TEST-FI04-bulk-invitation-page`.
- [x] **AC-FI03**: Repeating the send, or sending ids that were not previewed or that belong to club B, creates nothing. Concurrent sends are refused with 423. More than 50 ids are refused with 400. — evidence: #1856; `people/TEST-FI01-bulk-invitation` (repeat send), `TEST-FI02-bulk-invitation-isolation` (club B ids), `TEST-FI03-bulk-invitation-chunks` (423, 400 above 50).
- [x] **AC-FI04**: (Q-FI01) A coordinator invites only the guardians whose every ward is in the own sections and who hold no staff role. A coach cannot send. — evidence: #1865; `people/TEST-FI08-coordinator-bulk-invitation`.
- [x] **AC-FI05**: The counter shows joined / invited / not invited / no e-mail per group by DD-FI06 for the administrator (widget), the coordinator and the coach (phone). — evidence: #1865; `people/TEST-FI05-joined-counter`, `TEST-FI06-joined-counter-ui`.
- [x] **AC-FI06**: A guardian still invited N days after the invitation (default 5) gets exactly one reminder with a working 7-day link. No second reminder follows, and N = 0 sends none. — evidence: #1866; `people/TEST-FI07-invitation-reminder` (N = 5, one reminder, a second run sends none, N = 0 sends none, the link activates the account). Production sending stays off (`VEREINO_INVITATION_REMINDERS`) until the lawyer answers Q-FI06 (E55); that is an owner item, not this criterion.
- [x] **AC-FI07**: Every bulk run and reminder run is audited with counts only. Club B ids answer like unknown ids. — evidence: #1856, #1866; `people/TEST-FI01-bulk-invitation` and `TEST-FI07-invitation-reminder` (audit entries with counts only), `TEST-FI02-bulk-invitation-isolation` and the `ISSUE-628` isolation inventory (club B ids).
- [x] Every listed backend surface matches its recorded Open Mercato reference and uses the canonical shell/components, shared API helpers and semantic tokens. Each has complete loading, empty, error, conflict, keyboard, accessibility, responsive, light-mode and dark-mode states. — evidence: axe, 375 px and light and dark checks in `people/TEST-FI04-bulk-invitation-page`, `TEST-FI06-joined-counter-ui` and `TEST-FI08-coordinator-bulk-invitation`; follow-ups #1919, #1921, #1922, #1935, #1938.
- [x] Every affected API and UI path has self-contained integration coverage, and `yarn verify` passes. — evidence: `people/TEST-FI01`…`TEST-FI08`, `ISSUE-628`, `ISSUE-629`; `yarn verify` green on #1856, #1865 and #1866.

## Final Compliance Report

| Check | Status | Evidence / resolution |
|---|---|---|
| Applicable `AGENTS.md` files and routed guides/skills reviewed | pass | `AGENTS.md`, `.ai/guides/spec-delivery.md`, `SPEC-000-template.md`, `om-spec-writing`; the rules on club jobs (ISSUE-629), isolation inventory, 403 handling, tabs, `brand` badge and audit payloads are applied above |
| Data models, APIs, events, UI, and tests are internally consistent | pass | Requirement Traceability |
| Every workflow completes end to end without a catch-all integration phase | pass | J-FI01…J-FI04 each close in one phase |
| Platform-native reuse and extension points were chosen before custom code | pass | Reuse and Ownership Map; DD-FI01, DD-FI05, DD-FI07, DD-FI10 |
| UI contracts identify references, canonical components, and theme/state coverage | pass | UI and Interaction Contracts |
| Every phase has dependencies, bounded slices, tests, value, and an observable exit gate | pass | Implementation Phases |

Verdict: `Ready for implementation` — Ask First items 1–4 approved and Q-FI01…Q-FI05 resolved on [#1756](https://github.com/wladku/Vereino/issues/1756#issuecomment-7908068084) (2026-12-21); Q-FI06 (lawyer, E55) gates only the production enablement of the reminder.

## Open Questions

The owner decision of 2026-12-19 on #1759 is **settled and not a question**: one reminder after 5 days (club setting, default 5), sent once and never repeated.

**Ask First items: all four approved by the owner on 2026-12-21 ([#1756](https://github.com/wladku/Vereino/issues/1756#issuecomment-7908068084)), as specified:**

1. The new routes `GET`/`POST /api/people/invitations/bulk` and `GET /api/people/invitations/summary`, and the command `people.invitations.bulk_invite` (additive contracts).
2. The new club job key `people:invitation-reminders` (raises `SWEEP_SCHEDULES` 38 → 39).
3. The phase 3 migration: `club_core_club_settings.invitation_reminder_days` (Q-FI04) and, with Q-FI05, a nullable `people_invitation_links.created_by_user_id`.
4. With Q-FI01, the new feature `people.invitations.bulk` granted to `coordinator` (a widening of who may create accounts).

| ID | Question | Owner | Blocking? | Resolution / decision date |
|---|---|---|---|---|
| Q-FI01 | May a **coordinator** send the bulk invitation for the families of the own sections on the phone? Today only the administrator creates accounts. This would let coordinators create guardian accounts, limited to guardians whose every child is in their sections and who hold no staff role (IL-D03). **Recommended: yes, with that limit** (the epic names the coordinator; the IL-D03 limit already protects the link) | owner | phase 2 | **Approved 2026-12-21** (owner, [#1756](https://github.com/wladku/Vereino/issues/1756#issuecomment-7908068084), recommended default accepted): yes, with the IL-D03 limit: a coordinator sends for guardians whose every child is in the own sections and who hold no staff role; the new feature `people.invitations.bulk` is granted to `coordinator` |
| Q-FI02 | An account needs a **birth date** (age policy), and import sheets rarely hold parents' birth dates. Should a guardian with an active guardianship of a child and no birth date count as an adult for the invitation? **Recommended: no change for now.** The preview lists them as "no birth date" and links to the person page. Revisit after the first pilot import shows the number. Relaxing it changes a safety rule and is Ask First | owner | phase 1 | **Resolved 2026-12-21** (owner, [#1756](https://github.com/wladku/Vereino/issues/1756#issuecomment-7908068084), recommended default accepted): no change for now; guardians without a birth date are listed as "no birth date" with a link to the person page; revisit after the first pilot import |
| Q-FI03 | Should the bulk invitation reach **only guardians** of children in groups, or also **adult participants** without a guardian? **Recommended: guardians only** (the issue's scope; adults keep the per-person action) | owner | phase 1 | **Resolved 2026-12-21** (owner, [#1756](https://github.com/wladku/Vereino/issues/1756#issuecomment-7908068084), recommended default accepted): guardians of children in groups only; adult participants keep the per-person action |
| Q-FI04 | ⚠ Ask First migration: add the club setting column `invitation_reminder_days` (default 5, 0 = off)? **Recommended: yes** (the owner asked for a club setting). If not approved, phase 3 ships the fixed 5 days with no switch, and the setting follows in its own PR | owner | phase 3 | **Approved 2026-12-21** (owner, [#1756](https://github.com/wladku/Vereino/issues/1756#issuecomment-7908068084), Ask First migration): add `club_core_club_settings.invitation_reminder_days` (`smallint not null default 5`, 0–30, 0 = off) in phase 3; the agent generates and reviews the migration, the owner applies it |
| Q-FI05 | The reminder issues a personal invitation link, whose row requires `created_by_user_id` (the staff member who took it). The job has no user. **Recommended: make the column nullable (null = issued by the reminder job) in the same phase 3 migration as Q-FI04**, so the link's author is never misattributed. If no migration is approved, the fallback is the guardian's own user id, with the audit entry marking it as a reminder. Either way this is part of the Ask First migration | owner | phase 3 | **Approved 2026-12-21** (owner, [#1756](https://github.com/wladku/Vereino/issues/1756#issuecomment-7908068084), same Ask First migration): `people_invitation_links.created_by_user_id` becomes nullable (null = issued by the reminder job) |
| Q-FI06 | ⚠ Lawyer (E55 batched list): is art. 6(1)(b) the basis for inviting every imported guardian, and does the single reminder need an opt-out? **Working default: art. 6(1)(b), no opt-out**; the club can switch reminders off (N = 0); production enablement of the reminder waits for the answer | lawyer via owner | no | **Stays with the lawyer** (owner, [#1756](https://github.com/wladku/Vereino/issues/1756#issuecomment-7908068084), 2026-12-21): on the E55 batched list; working default art. 6(1)(b), no opt-out, the club can set N = 0. It gates only the production enablement of the reminder (`VEREINO_INVITATION_REMINDERS`), not the build or staging |

## Changelog

Each change is its own file in `.ai/specs/changelog/2026-12-19-vereino-family-invitations-after-import/` (`YYYY-MM-DD-<slug>.md`, one `| date | change |` row). Never add rows to this section.
