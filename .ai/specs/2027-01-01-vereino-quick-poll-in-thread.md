# Vereino — A quick poll in a thread (one question, a few answers)

**Date**: 2027-01-01
**Status**: Draft — spec work approved by the owner on 2027-01-01 (owner decision on #2189); nothing is built until the owner answers the Ask First items Q-QP01 to Q-QP04 below. Spec issue #2189.

> Use `om-spec-writing` for every new application, multi-module feature, or other non-trivial business slice. Keep every section below; write `N/A — {reason}` when a section does not apply. Change the status to `Ready for implementation` only after every blocking open question is resolved and the traceability table covers every requirement.

## TLDR

Clubs settle small questions in the group chat as polls: which day suits, who brings what, which kit colour. Vereino has threads and attendance declarations but no way to ask one question with a few answers, so those questions stay in the chat, and the chat stays the place parents look first (A01, A07). This spec adds **a poll attached to one announcement message of a thread**:

- **Who asks.** Whoever may post an announcement in that thread scope today (`POSTING_KINDS`: club → `club_admin`; section → `coordinator`, `club_admin`; group, activity, session → `coach`, `coordinator`, `club_admin`). The composer of a new announcement, or of a staff message to everyone in an existing thread, gets **"Add a poll"**: a question, 2 to 6 answers, "one answer" or "several answers", and an optional closing time. Not in direct threads or case threads.
- **Who answers.** Everyone the message reaches who can read the thread: guardians, adult members and players with an account, and staff. **One tap** on the phone; the answer can be changed or withdrawn until the poll closes.
- **Who sees what.** Everyone addressed sees the counts per answer. Only the thread's staff (`isThreadStaff`: the thread's author, participants reached as staff such as its coaches, the section coordinator and the club administrator) and the poll's author see the names and who has not answered yet. In phase 3 a club setting lets addressed adults see the names of adults who answered (as R15 does for call-ups).
- **No account.** Phase 2 sends each e-mail recipient a personal link (as the attendance declaration does) that opens the poll without signing in and records the answer in one tap.
- **Notices.** The poll rides on its message: the existing in-app notice and e-mail of the message (`communication.announcement` for a new thread, `communication.reply` for a staff message in an existing one) carry the question. **No notice per answer.** Phase 3 adds one in-app notice to the author when the poll closes.
- **Never attendance.** A poll never writes, reads or replaces an attendance declaration; in a session thread the composer points to the declaration instead.
- **Owned by `communication`** (the poll is part of a message; no new module).
- **Ask First (open):** one migration with three tables (Q-QP01), the routes, commands and additive payload fields (Q-QP02), the daily club job `communication:polls` that deletes names 180 days after the close (Q-QP10, phase 1), the personal link with its sessionless token lookup and its table (Q-QP03), the notification type `communication.poll_closed` and the club setting `pollAnswerNames` with its `club_core` column (Q-QP04).
- **Phases:** 1 — the poll in a thread, answered in the app, with counts, names for staff, export, erasure, retention and isolation; 2 — the personal link and the e-mail with one-tap answers; 3 — the closing notice and the club setting for names.

## Problem Statement

- **Today.** A coach who wants to know "Saturday or Sunday for the make-up training?" or "who brings the cake to the Christmas training?" posts a poll in the Messenger or WhatsApp group. Vereino's thread can carry the question only as text, and twenty parents answer with twenty replies the coach must count by hand; replies from members reach only staff (`audience = staff`), so parents cannot even see the tally.
- **Consequences.** The chat stays the place parents look first, which is the adoption risk A01 (guardians declare in Vereino instead of the Messenger poll) and A07 (notices reach guardians) the product brief accepts untested (D21). Every question that only the chat can answer trains parents to open the chat, not Vereino.
- **Evidence.** Product brief, *Problems* (the coach posts "a poll in the group channel"; lines on the Messenger poll as current practice); first-club meeting of 2026-11-26 (contact with parents is only in chat groups); research `2026-10-20-moscow.md` ("we go back to Messenger polls"; "kit orders (size survey)"); club management spec (`implemented/2026-10-20-vereino-club-management.md`: "the club can drop attendance polls on Messenger" — attendance is already covered by declarations; other polls are not).
- **Why the existing features do not cover it.** The attendance declaration answers one fixed question (am I coming to this session) per child and session. The thread carries free text. Neither counts answers to a club's own question.

## Overview and Success Measures

- **Primary outcome:** at a club using threads, at least 2 polls a month per active group within the first two months after phase 1, with at least half of the addressed people answering in Vereino (app or link).
- **Leading indicators:** polls created per week per club; share of addressed people answering within 24 h; share of answers through the personal link (phase 2); polls in session threads whose question looks like attendance (manual sample, to check the "never attendance" rule works).
- **Baseline:** 0 — the concept does not exist.
- **Market / product reference:** Spond (polls in group posts, visible voters, a closing time), TeamSnap (availability only; no general polls), Heja (polls in the team chat, one tap), WhatsApp and Messenger polls (single or multiple choice, voters visible to all, no closing time), Slack and Teams polls (anonymous or named, closing). Adopted: one question with up to a handful of answers, single or multiple choice, one tap, changeable answer, optional close. Rejected: voters visible to everyone by default (Vereino addresses guardians of minors; names stay with staff unless the club decides otherwise), anonymous voting (non-goal), free-text "other" answers (they would bring free text about people into counts), time-slot polls (non-goal).

## Goals

- **REQ-QP01** — A person who may post an announcement in a club, section, group, activity or session thread can attach one poll (question, 2–6 answers, one or several choices, optional closing time) to a new announcement or to a staff message to everyone in that thread.
- **REQ-QP02** — Everyone the poll's message reaches who can read the thread answers in one tap on the phone, changes or withdraws the answer until the poll closes, and sees the counts per answer.
- **REQ-QP03** — The poll's staff (the thread's staff by `isThreadStaff`, plus the poll's author) see who chose which answer and who among the addressed has not answered; nobody else sees names (until phase 3's setting allows adult names).
- **REQ-QP04** — The author, the section coordinator or the club administrator can close a poll early; a poll with a closing time closes by itself at that time; a closed poll takes no answers and shows the final counts.
- **REQ-QP05** — A poll never replaces the attendance declaration: it never reads or writes declarations, and the composer in a session or activity thread says so and points to the declaration.
- **REQ-QP06** — Polls are club data: club-scoped, listed in `COMMUNICATION_CLUB_TABLES` (exported and deleted with the club), a person's own answers are in their data export and are erased with the person, and every route is covered by cross-club isolation probes (a club B id answers 404).
- **REQ-QP07** — The message's existing in-app notice and e-mail (`communication.announcement` or `communication.reply`) carry the poll question and its answers; no notice or e-mail is sent per answer; the chat share text, asked for that message, includes the question and the thread link (which needs sign-in; people without an account answer through their e-mail link in phase 2).
- **REQ-QP08** (phase 2) — An e-mail recipient answers without an account through a personal link: the e-mail lists the answers as links that open the poll with that answer chosen, and one tap records it; the link works until the poll closes and for at most 31 days, only while its person can still read the thread, and dead links are deleted 30 days after expiry (R9).
- **REQ-QP09** — The names behind answers are deleted 180 days after the poll closed, keeping only the final counts (daily club job `communication:polls`).
- **REQ-QP10** (phase 3) — The author gets one in-app notice when the poll closes (within an hour of a timed close), with the final counts one tap away.
- **REQ-QP11** (phase 3) — A club setting `pollAnswerNames` (`staff` default, `addressed`) lets addressed adults see the names of adults per answer (never a child's name, a minor's answer by name, the family context or the not-answered list); with `addressed` the poll says so above the answers before anyone answers.

## Non-goals

- Time-slot polls for scheduling a session (a separate capability; Doodle-like grids).
- Anonymous voting, secret ballots, quorum or board decisions.
- Polls on the public club page, on public session pages or in the public share of a message beyond its question and link.
- Free-text answers, an "other" answer, images in answers, ranking.
- Reminders to people who have not answered (the staff list of non-answerers lets the coach ask; a reminder job is a later question).
- Editing the question or the answers after posting (delete the message and post again; DD-QP06).
- Polls in direct threads, case threads and module-scope threads (`communication.threads.create_in_scope`); a thread marked as a case closes its open polls.
- A chat integration (D09, N03): the share text with a link to paste into the group chat stays the bridge.
- Anything about attendance: no "I'm coming" poll, no import of poll answers into declarations, no poll on the session page outside its thread.

## Proposed Solution

A poll is an optional child of one `ThreadMessage` of kind `message` with audience `all`. It is created in the same command and transaction as its message (`communication.threads.create` or `communication.threads.reply` for a staff message to everyone), so a poll never exists without its message and a message's deletion (tombstone) removes its poll. Answers are one row per poll and person, holding the chosen answer ids; changing an answer replaces the row's ids, withdrawing deletes the row. The poll has no state column beyond `closed_at`: a poll is open while `closed_at` is null and `closes_at` is null or in the future, so the automatic close needs no job (the state is computed on read and enforced in the answer command).

Who may answer is the thread's existing read rule (`visibleHeader` in `communication/services/threads.ts`: a participant, or a staff role on the thread's section) at the time of the answer. Counts are computed from the answer rows. Names are returned only to the poll's staff (`isThreadStaff` in `lib/thread-rules.ts`, or the poll's author). The **addressed** people are the thread's participants (`communication_thread_participants`) the message reaches, minus its author: a person with an account, or an adult or guardian reachable by e-mail (the same reachability as `resolveAudience`); a child participant without an own account is not addressed, their guardians are. "Not answered" is the addressed people minus the answerers.

Phase 2 adds a personal link per e-mail recipient, built on the foundation `TokenLinkService` exactly like `activities_declaration_tokens`: the message's e-mail (template `communication.announcement` or `communication.reply`) gets, for a message with a poll, the question and one link per answer to `/club/poll/[token]?answer=<id>`. Opening the link shows the poll with that answer chosen and a single "Send answer" button (a GET never records an answer). Phase 3 adds the closing notice and the club setting for names.

### Design Decisions and Alternatives

| Decision | Rationale | Alternative considered | Why rejected / deferred |
|---|---|---|---|
| DD-QP01 The poll belongs to `communication` and is attached to one `ThreadMessage` (unique `message_id`) | the poll is part of a message: it inherits the thread's scope, participants, access, notice, e-mail, share text and deletion; no new module, no cross-module relation | a new `polls` module linked by message id | two modules must then agree on message deletion, access and delivery; nothing else uses polls |
| DD-QP02 Only messages with audience `all` carry a poll (new announcement, or a staff message to everyone in an existing thread) | a member's reply has audience `staff`; a poll only makes sense where everyone addressed can answer | allowing polls in member replies | the addressed set would be staff only, which is not the use |
| DD-QP03 Who may create = the existing announcement rule (`POSTING_KINDS` per scope) plus `communication.post`; scopes club, section, group, activity, occurrence; not direct, not a case | the issue names "the roles that may post an announcement"; no new feature id, no role-name check | a separate feature `communication.polls.manage` | one more grant for the same people; Q-QP06 keeps it open |
| DD-QP04 One answer row per poll and person with `option_ids uuid[]`; change = replace, withdraw = delete | a person holds exactly one current answer, which makes "change before close" a single upsert and the unique index the concurrency guard | one row per chosen answer | several rows per person need a delete-and-insert per change and cannot use a single unique key |
| DD-QP05 Answers are per person, not per child or family: each guardian answers for themselves | the questions are about the person answering ("which day suits you", "I bring the cake"); two guardians may disagree; simplest rule to explain | one answer per family / per child | needs a family model the thread does not have and hides one guardian's answer behind the other's; Q-QP07 |
| DD-QP06 A poll is immutable after posting; revising the message changes its text only; deleting the message deletes the poll and its answers | answers given to one wording must not silently count for another | editing before the first answer | a race with the first answer; the rule "delete and post again" is simpler and already how message kinds work |
| DD-QP07 Closed = `closed_at` set or `closes_at` passed, computed on read; the answer command checks the same rule in its transaction | no timing dependency on a job; a poll is closed exactly at its time | a job that sets `closed_at` at `closes_at` | the state would lag behind the time by the job's cadence |
| DD-QP08 Counts to everyone addressed at all times, names and "not answered" to staff only | the issue's rule; guardians of minors see each other only under club settings with consent today (R15) | counts only after answering | a hidden tally pushes people to answer just to see it and hurts the one-tap use |
| DD-QP09 Question and answer labels are encrypted (`encryptedField`, like the message body); the create command stays not replayable | a question can name a person ("Can Kuba's parents drive on Saturday?"); the message body is already encrypted | plain text | free text about people stays encrypted at rest (S9) |
| DD-QP10 No notice per answer; the poll reuses the announcement's notice and e-mail | the issue's rule; a notice per answer would flood the author | a notice per answer to the author | noise; the staff result view answers "who has answered" |
| DD-QP11 (phase 2) A personal link per e-mail recipient on the foundation `TokenLinkService` (`until_expiry`), lifetime the poll's close, at most 31 days | the declaration link pattern (R9, D-024-style single lookup) is approved and known; one tap from the e-mail | answering only in the app | guardians without an account (the majority at first) would stay in the chat |
| DD-QP12 (phase 3) One in-app notice `communication.poll_closed` to the author when the poll closes: from the close command's event at once, or from the hourly step of `communication:polls` for a timed close | the author wants the result without checking; one notice per poll | a notice to everyone addressed | noise; the counts are already visible in the thread |
| DD-QP13 (phase 3) Club setting `pollAnswerNames` (`staff` or `addressed`, default `staff`) in `club_core_club_settings`, shown on the poll before answering when `addressed`; `addressed` shows adults' names only, without family context or the not-answered list | as R15 for call-ups: the club decides; transparency before the answer instead of a new consent | reusing the presence consent `share_presence_with_guardians_at` | that consent is about presence at sessions, not opinions; a lawyer item (L-QP01) |

## Domain Vocabulary and Business Rules

| Term / invariant | Precise meaning or rule | Source of truth | Failure behavior |
|---|---|---|---|
| Poll | one question with 2–6 answers attached to exactly one `ThreadMessage` of kind `message` and audience `all`; at most one poll per message | `communication_polls.message_id` (unique) | a second poll on a message → 409 `communication.poll_exists` |
| Question | 1–200 characters after trim, encrypted | `communication_polls.question` | 422 `communication.poll_question_invalid` with `field: poll.question` |
| Answer (option) | 1–80 characters after trim, unique within the poll (case-insensitive), ordered by `position` 0–5, encrypted | `communication_poll_options` | fewer than 2 or more than 6, empty or duplicate → 422 `communication.poll_options_invalid` with `field: poll.options[i]` |
| One or several | `allows_multiple = false`: exactly one answer id per person; `true`: 1 to all answer ids | `communication_polls.allows_multiple` | wrong count → 422 `communication.poll_answer_invalid` |
| Closing time | optional; at least 15 minutes and at most 60 days after posting; stored UTC, shown in the club's time zone | `communication_polls.closes_at` | out of range → 422 `communication.poll_closes_at_invalid` |
| Open / closed | closed when `closed_at` is set or `closes_at <= now()`; open otherwise | computed (`lib/polls.ts` `pollState`) | an answer to a closed poll → 409 `communication.poll_closed` |
| Addressed person | a thread participant the message reaches, minus its author, with an account or reachable by e-mail (a child without an own account is reached through their guardians); may answer only while `visibleHeader` lets them read the thread | `communication_thread_participants`, `visibleHeader` | a person of the club who cannot read the thread → 403 `scope_denied` (as every thread route today); an unknown id or a club B id → 404 (D-034) |
| Answer | at most one row per (poll, person) with 1..n answer ids of that poll; `via` = `app` or `link` | `communication_poll_answers` (unique `poll_id, person_id`) | an unknown answer id → 422; concurrent taps → the unique key keeps one row, last write wins for the person's own row |
| Staff of the poll | `isThreadStaff` (the thread's author, participants reached as staff, a coordinator of the thread's section, the club administrator) or the poll's author | `lib/thread-rules.ts` `isThreadStaff` | others get counts only |
| Close early | by the poll's author, the section coordinator or the club administrator (the people who may delete the message); marking the thread as a case (`communication.threads.mark_case`) also closes its open polls | `communication.polls.close` | others → 403 `communication.poll_close_forbidden` |
| Deleted poll | the message became a tombstone: `deleted_at` set on the poll, its answers and links deleted in the same transaction | `communication.messages.delete` | the thread shows the tombstone only |
| Never attendance | poll commands read and write no `activities` data; no seam between polls and declarations | design rule, TEST-QP05 | — |
| Final counts | when answers are purged 180 days after close, the per-answer counts are stored on the poll | `communication_polls.final_counts` | staff see counts without names after the purge |

## Users, Permissions, and Scope

| Actor | Allowed outcomes | Scope rule | Required feature IDs |
|---|---|---|---|
| Coach, coordinator, club administrator | create a poll where `POSTING_KINDS` lets them announce; see names and non-answerers as the poll's staff; close (coordinator, admin, poll author) | the thread's scope; trusted club scope from the session | `communication.post` (create), `communication.view` |
| Guardian, adult member, player with an account | answer, change, withdraw; see counts | a participant who can read the thread | `communication.view` |
| E-mail recipient without an account (phase 2) | open the poll by personal link, answer, change, withdraw until close | the link's tenant and organization, found by the single token-hash lookup | none (sessionless) |
| Club administrator (phase 3) | set `pollAnswerNames` | own club | `club_core.settings.manage` (existing settings page) |

Trusted `tenantId` and `organizationId` come from the session's club scope on every authenticated route; payload scope is never read. **System scope (phase 2 only, Ask First Q-QP03):** the sessionless routes `GET /api/communication/poll-links/{token}` and `PUT …/answer` run exactly one read-only, index-backed lookup of `communication_poll_links.token_hash` in `communication/services/poll-links.ts`, only on a club's own address after the D-024 host lookup; the found link must belong to the host's club, and every further query narrows to its tenant and organization. This is a new entry in the `AGENTS.md` list of approved exceptions and lands in the same PR as the code once approved.

## Reuse and Ownership Map

| Capability | Reuse / extend / app-own | Existing module or new module | Integration seam | Why |
|---|---|---|---|---|
| Thread, message, participants, access | reuse | `communication` | same module | the poll is part of a message |
| Who may create | reuse | `communication` `POSTING_KINDS` + `communication.post` | same module | no new role or feature |
| Delivery (in-app notice, e-mail) | reuse + extend template params | `foundation` dispatch, templates `communication.announcement` and `communication.reply` (shared strict `messageParams`) | additive params `poll?: { question, options[] }` | no new notice per answer |
| Personal link (phase 2) | reuse | `foundation` `TokenLinkService`, `tokenLinkColumns` | DI `FOUNDATION_TOKEN_LINKS` | same pattern as declaration links |
| Web push | reuse | `web_push` category `messages` of `communication.announcement` | none new; `communication.poll_closed` (phase 3) joins category `messages` through the push allow list | no new category |
| Club access state (read-only lapse) | reuse | `club_core.access-read-only` interceptor | command interceptor | answer and close commands are blocked like other writes |
| Data export | extend | `people.dataExport.communication` | same contributor | own answers join the existing export |
| Erasure | app-own (new contributor) | `people.departure.communication` | departure contributor with `erase`, `hasHistory` false | deletes the person's answers and links (S9.6) without blocking the deletion of a mistaken person |
| Club tables | extend | `COMMUNICATION_CLUB_TABLES` | `registerClubDataContributor` | export-club / delete-club |
| Club setting (phase 3) | extend | `club_core` settings (`club_core.settings.update`) | setting read through the existing club settings service | as R15 |
| Share text | extend | `GET /api/communication/share-text` | additive optional `messageId`; with a poll message, a question line | D09, N03 |

## Architecture and Data Flow

```text
coach composer ── POST /api/communication/threads (poll?) ──► communication.threads.create
                  POST /threads/{id}/replies (poll?, staff, audience all) ──► communication.threads.reply
                      └─ writes message + communication_polls + communication_poll_options (one transaction)
                      └─ post-commit: dispatch communication.announcement / communication.reply (in-app + e-mail, poll params)
                                       phase 2: + one poll link per e-mail recipient (secret in delivery)

member thread ── GET /threads/{id} (messages[].poll: counts, myAnswer, state) 
              ── PUT /api/communication/polls/{id}/answer ──► communication.polls.answer
              ── DELETE /api/communication/polls/{id}/answer ──► communication.polls.withdraw_answer
staff         ── GET /api/communication/polls/{id}/results (names, not answered)
              ── POST /api/communication/polls/{id}/close ──► communication.polls.close ──► event communication.poll.closed
e-mail link   ── /club/poll/{token}?answer=… ── GET /api/communication/poll-links/{token}
                                             ── PUT /api/communication/poll-links/{token}/answer ──► communication.polls.answer_by_link
club job communication:polls ── daily: purge names 180 d after close (phase 1), dead links (phase 2); hourly: closing notices (phase 3)
```

- **Module boundaries:** everything in `communication`; `people` reaches polls only through the export and departure contributors; `club_core` only holds the phase 3 setting; no `activities` seam (REQ-QP05).
- **Extension points:** `visibleHeader` and `isThreadStaff`, dispatch templates, the push allow list, the data export and departure contributors, `registerClubDataContributor`, the club job registry.
- **Alternatives considered:** a poll as a message kind (`kind = poll`) — rejected: the poll needs the message's text and the kinds are a revision chain; a poll as structured data in the message body — rejected: the body is encrypted free text and counts need rows.
- **Compatibility:** all payload changes are additive optional fields (`poll` in the POST bodies, `messages[].poll` in `GET /threads/{id}`, `poll` in the e-mail params, `messageId` and a question line in the share text). Existing clients ignore them (`BACKWARD_COMPATIBILITY.md`, additive-only for Vereino routes).

## User Journeys

### Journey J-QP01 — The coach asks

1. The coach opens the U11 group thread (`/club/messages/[threadId]`) or "New announcement" (`/club/messages/new`) and taps **"Add a poll"** under the text.
2. Types the question "Which day for the make-up training?", the answers "Saturday 10:00" and "Sunday 10:00", leaves "One answer", sets "Closes" to Thursday 20:00, and taps **Send**.
3. The message with the poll appears in the thread; guardians get the usual announcement notice and e-mail with the question. The coach taps "Copy for group chat" on the message and pastes the text with the question and the thread link into the WhatsApp group (D09); guardians without an account answer from their own e-mail link (phase 2), not from the chat link.
4. Failures: an empty answer or a duplicate is marked at its field and listed in `ErrorSummary`; a closing time in the past is refused at the field; a lapsed club (read-only) gets the existing read-only notice.

### Journey J-QP02 — The guardian answers in one tap

1. The guardian opens the notice or the thread on the phone; the poll card is marked "Waits for your answer" (awaiting token, DD-VS05).
2. Taps "Sunday 10:00"; the card shows the choice ticked and the counts "Saturday 4 · Sunday 9", and "You answered · Change".
3. Later taps "Saturday 10:00" to change (single choice replaces) or "Withdraw answer".
4. Failures: after the close the buttons are gone and the card says "Closed Thu 20:00"; an answer arriving after the close gets 409 and the card reloads closed; offline → the existing error toast, the choice is not shown as saved.

### Journey J-QP03 — The coach reads the result

1. The coach taps "Results" on the poll card: per answer the count and the names (guardian names, with the child's name as context where the person is a guardian in the group), then "Not answered (10)" with names.
2. Taps "Close now" to end early (confirmation dialog); the card shows "Closed" with the final counts.
3. Phase 3: when the poll closes by itself, the coach gets one in-app notice "Poll closed: Which day for the make-up training?".
4. Failures: a 409 on close (someone else closed it) reloads and shows "Already closed by {name} at {time}".

### Journey J-QP04 — A guardian without an account (phase 2)

1. The e-mail "New message from U11 — Which day for the make-up training?" lists "Saturday 10:00" and "Sunday 10:00" as links.
2. Tapping "Sunday 10:00" opens `/club/poll/[token]?answer=…` on the club's address with that answer chosen and a **Send answer** button; one tap records it and shows the counts.
3. The same link later shows the current answer with "Change" and "Withdraw".
4. Failures: a guardian who has left the group gets the dead-link page on a new answer; an expired or unknown link shows "This link no longer works" with the club's sign-in and "send me a new link" (none in phase 2: the guardian asks the coach); a closed poll shows the final counts without buttons.

## UI and Interaction Contracts

Reference: `.ai/guides/backend-ui.md` (member pages part), the thread page `communication/components/club/ClubThreadPage.tsx` with `components/ThreadMessages.tsx` and `ThreadComposer.tsx`, the delivery counts `DeliveryStatusList`, the declaration link page `activities/components/public/DeclarationLinkView`, and the new app style (`.ai/specs/2026-12-30-vereino-new-app-style.md`: `DecisionCard` and the awaiting token only for "waits for your answer", DD-VS05; labels wrap, DD-VS10). Member pages use Tailwind and `@vereino/ui`; no `DataTable`/`CrudForm` (member surfaces, not admin CRUD). Required-field rules of `AGENTS.md` (#1331) apply to the poll form.

Mockups (illustrative, 375 px): [`assets/vereino-quick-poll-in-thread/mockup-01-poll-in-thread.png`](assets/vereino-quick-poll-in-thread/mockup-01-poll-in-thread.png) (the poll in the thread, before and after answering), [`mockup-02-staff-result-and-composer.png`](assets/vereino-quick-poll-in-thread/mockup-02-staff-result-and-composer.png) (the composer and the staff result), [`mockup-03-personal-link.png`](assets/vereino-quick-poll-in-thread/mockup-03-personal-link.png) (the e-mail and the personal link page). The HTML sources sit beside them.

![The poll in a thread](assets/vereino-quick-poll-in-thread/mockup-01-poll-in-thread.png)
![Composer and staff result](assets/vereino-quick-poll-in-thread/mockup-02-staff-result-and-composer.png)
![E-mail and personal link](assets/vereino-quick-poll-in-thread/mockup-03-personal-link.png)

| Surface / route | Purpose and primary actions | Data source / mutations | Closest installed reference | Canonical shell / components | Required states | Requirement IDs |
|---|---|---|---|---|---|---|
| `/club/messages/new` and the staff composer of `/club/messages/[threadId]` | "Add a poll": question, answers (add/remove, 2–6), one/several, closing time | `POST /api/communication/threads`, `POST …/replies` with `poll` | `ThreadComposer.tsx`, `ClubNewMessagePage.tsx` | `Input`, `Button`, `RadioGroup`, date-time field, `RequiredMark`, `RequiredNote`, `ErrorSummary`, `FieldErrorMessage` | hidden without `communication.post`, for member replies, in direct, case and module-scope threads; validation errors; 409/422; read-only club | REQ-QP01, REQ-QP05 |
| `/club/messages/[threadId]` poll card | answer in one tap, change, withdraw; counts; closed state | `messages[].poll` of `GET /threads/{id}`; `PUT`/`DELETE …/polls/{id}/answer` | `ThreadMessages.tsx` message row | `DecisionCard` (awaiting only while unanswered and open), option buttons (`role="radio"`/`checkbox` in a `role="radiogroup"`/group), count bars, `StatusTag` | loading, unanswered, answered, closed, error, 409 closed, tombstone | REQ-QP02, REQ-QP04 |
| `/club/messages/[threadId]` poll results sheet (the poll's staff) | names per answer, not answered, "Close now" | `GET …/polls/{id}/results`; `POST …/polls/{id}/close` | `DeliveryStatusList` | sheet/dialog, list, `Button`, confirm dialog | loading, no answers yet, error, 409 already closed | REQ-QP03, REQ-QP04 |
| `/club/poll/[token]` (phase 2) | answer without an account | `GET`/`PUT /api/communication/poll-links/{token}…` | `DeclarationLinkView` | club frame, poll card as above | loading, chosen from e-mail, answered, closed, dead link | REQ-QP08 |
| `/backend` club settings (phase 3) | `pollAnswerNames` | `club_core.settings.update` | the R15 `showCalledUpChildren` field | existing settings `CrudForm` | as the settings page | REQ-QP11 |

### UI architecture

| Role | Navigation groups in order | Dashboard / injected widgets | Login-to-primary-task flow |
|---|---|---|---|
| Coach | unchanged (Messages → thread) | none new | Messages → thread → "Add a poll" → Send (3 taps + typing) |
| Guardian | unchanged | none new | notice → thread → tap an answer (2 taps); e-mail link → Send (2 taps, phase 2) |

| Surface / widget | Empty state guidance and action | Responsive behavior | Keyboard / focus behavior |
|---|---|---|---|
| Poll card | "No answers yet" under the answers | one column at 320/375 px; long labels wrap | answers are a radio group (single) or checkbox group (several), arrow keys move, Space/Enter chooses; the count change is announced in an `aria-live="polite"` line |
| Results sheet | "Nobody has answered yet" | full-height sheet on the phone | focus moves to the sheet title; Esc closes; focus returns to "Results" |
| Poll form | "Add at least two answers" hint | answers stack; "Add answer" below | each answer field labelled "Answer 1…6"; remove buttons named "Remove answer N" |

### `/club/messages/[threadId]` — the poll card

```text
┌ Coach Adam · U11 · Thu 18:40 ───────────────────────────────┐
│ Make-up training for the cancelled Tuesday.                  │
│ ┌ Poll · waits for your answer ─────── closes Thu 20:00 ┐   │
│ │ Which day for the make-up training?                    │   │
│ │ ( ) Saturday 10:00                         ████ 4      │   │
│ │ (•) Sunday 10:00                           █████████ 9 │   │
│ │ One answer · 13 answered · [Withdraw answer]           │   │
│ └────────────────────────────────────────────── [Results]┘   │ (Results: staff only)
└──────────────────────────────────────────────────────────────┘
```

- **Behavior:** a tap on an answer saves at once (single choice) or toggles (several; saved on each toggle); the card shows the saving state on the tapped answer and reverts it on error. Counts are visible to every addressed person from the start. A closed poll shows counts and "Closed {time}" without buttons. A message revision keeps the poll; a tombstone hides it. In a session or activity thread the composer shows "For who comes to the session, use the attendance declaration" under "Add a poll" (REQ-QP05).
- **Responsive and accessibility:** 375 px first, 320 px without overflow; every answer button is at least 44 px high with its label and count in its accessible name ("Sunday 10:00, 9 answers, chosen"); count bars are decorative (`aria-hidden`); axe clean.
- **Localization:** keys under `communication.polls.*` in `en.json` and `pl.json` (pl: "Ankieta", "Dodaj ankietę", "Czeka na Twoją odpowiedź", "Zmień", "Wycofaj odpowiedź", "Wyniki", "Zamknij teraz", "Nie odpowiedzieli"); counts with plural forms.
- **Design-system and theming:** semantic tokens; the awaiting token only on an unanswered open poll (DD-VS05, `ds:check` rule); the chosen answer uses `--primary` (DD-VS06); light and dark checked.

## Data Models

### `communication_polls` (`Poll`, `ScopedEntityBase`)

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `id` | UUID, required | primary key | no | `randomUUID()` at create (lesson `orm-created-row-has-no-id-before-flush`) |
| `tenant_id` / `organization_id` | UUID, required | `communication_polls_tenant_org_idx` | no | trusted context only |
| `thread_id` | UUID, required | index (`thread_id`) | no | the message's thread |
| `message_id` | UUID, required | unique | no | the `ThreadMessage` (kind `message`, audience `all`) |
| `question` | text, required | — | yes (`communication:poll.question`) | 1–200 chars |
| `allows_multiple` | boolean, required | — | no | immutable |
| `closes_at` | timestamptz, null | — | no | 15 min – 60 days after create; immutable |
| `closed_at` | timestamptz, null | — | no | set by close |
| `closed_by_person_id` | UUID, null | — | no | who closed early |
| `created_by_person_id` | UUID, required | — | no | the author |
| `final_counts` | jsonb, null | — | no | `{ [optionId]: count }` written when names are purged (REQ-QP09) |
| `closed_notice_sent_at` | timestamptz, null | — | no | phase 3: idempotency of the closing notice |
| `created_at` / `updated_at` / `deleted_at` | timestamptz | — | no | `updated_at` is the optimistic-lock version for close |

### `communication_poll_options` (`PollOption`)

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `id`, `tenant_id`, `organization_id` | UUID | tenant/org index | no | — |
| `poll_id` | UUID, required | unique (`poll_id`, `position`) | no | — |
| `position` | smallint 0–5 | as above | no | immutable |
| `label` | text, required | — | yes (`communication:poll_option.label`) | 1–80 chars, unique in poll (checked before encryption) |

### `communication_poll_answers` (`PollAnswer`)

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `id`, `tenant_id`, `organization_id` | UUID | tenant/org index | no | — |
| `poll_id` | UUID, required | unique (`poll_id`, `person_id`) | no | — |
| `person_id` | UUID, required | index (`person_id`) for export and erasure | no (a person id; the answer itself is not special-category data) | — |
| `option_ids` | uuid[], required, 1..6 | — | no | ids of the poll's options; single choice → exactly 1 |
| `via` | text (`app` or `link`), required | — | no | — |
| `created_at` / `updated_at` | timestamptz | — | no | replaced on change, row deleted on withdraw, on erasure and 180 days after close |

### `communication_poll_links` (`PollLink`, phase 2)

`tokenLinkColumns({ use: 'until_expiry' })` (`token_hash` unique, `expires_at`, `used_count`, `last_used_at`, `deleted_at`) plus `poll_id`, `person_id` (the e-mail recipient), tenant/org. Unique (`poll_id`, `person_id`) among live rows. `expires_at` = the poll's `closes_at`, capped at 31 days after sending (closing early ends it at the close). Deleted 30 days after expiry or the poll's deletion (R9, `TokenLinkService.purgeDead`).

All four tables join `COMMUNICATION_CLUB_TABLES` in the PR that creates them. Migrations are additive (`yarn db:generate`, reviewed SQL, never applied by the agent). The encryption map gains `communication:poll.question` and `communication:poll_option.label`. Retention: a new row in `docs/compliance/retention.md` for answers (names deleted 180 days after close, counts kept; REQ-QP09, phase 1) and the links join R9 (phase 2).

## API, Command, and Error Contracts

All routes are custom guarded routes with per-method `metadata` (`requireAuth` except the phase 2 token routes) and `openApi`, scope from the session, business error codes in `communication/lib/error-codes.ts` thrown from `api/errors.ts`. An unknown poll id or one of another club answers 404; a poll of the caller's club in a thread the caller cannot read answers 403 `scope_denied`, as every thread route does today.

| Method / command | Path / ID | Auth and feature gate | Input | Success response / event | Errors and concurrency | Requirement IDs |
|---|---|---|---|---|---|---|
| `POST` (additive) | `/api/communication/threads` → `communication.threads.create` | auth + `communication.post` + `POSTING_KINDS` | existing body + `poll?: { question, options: string[2..6], allowsMultiple, closesAt? }` | 201 as today; `poll` in the created message | 422 per field; 403 as today | REQ-QP01 |
| `POST` (additive) | `/api/communication/threads/{id}/replies` → `communication.threads.reply` | as today; `poll` accepted only from a staff author posting to everyone in a club/section/group/activity/occurrence thread that is not a case | + `poll?` | 201 as today; notice and e-mail `communication.reply` with poll params | 422 `communication.poll_not_allowed_here` | REQ-QP01 |
| `GET` (additive) | `/api/communication/threads/{id}` | as today | — | `messages[].poll?: { id, question, options[{id,label,count}], allowsMultiple, closesAt, closedAt, state, answeredCount, myAnswer: optionIds or null, canSeeNames, canClose, updatedAt }` | as today | REQ-QP02 |
| `PUT` | `/api/communication/polls/{id}/answer` → `communication.polls.answer` | auth + `communication.view` + thread read | `{ optionIds: uuid[] }` | 200 `{ poll }` (same shape) | 404 unknown; 403 `scope_denied`; 409 `communication.poll_closed`; 422 `communication.poll_answer_invalid` | REQ-QP02 |
| `DELETE` | `/api/communication/polls/{id}/answer` → `communication.polls.withdraw_answer` | as above | — | 200 `{ poll }` | 404; 409 closed | REQ-QP02 |
| `GET` | `/api/communication/polls/{id}/results` | auth + `communication.view` + the poll's staff | — | `{ options[{id,label,count,people[{personId,displayName,contextLabel}]}], notAnswered[{personId,displayName,contextLabel}], addressedCount }` | 404 unknown; 403 `communication.poll_results_forbidden` for an addressed non-staff person (client uses `nullWhenForbidden`) | REQ-QP03 |
| `POST` | `/api/communication/polls/{id}/close` → `communication.polls.close` | auth + author, section coordinator or club admin | `{ updatedAt }` | 200 `{ poll }`; event `communication.poll.closed` | 404 unknown; 403 `communication.poll_close_forbidden`; 409 stale version or already closed | REQ-QP04 |
| `GET` (additive) | `/api/communication/share-text` | as today (`communication.post`) | + optional `messageId` of a message of the thread | with a poll message, the text gains "Poll: {question}" before the thread link | 404 unknown message | REQ-QP07 |
| `GET` (phase 2) | `/api/communication/poll-links/{token}` | none (sessionless, club address only) | — | `{ poll }` without `canSeeNames`/`canClose` | 404 unknown, expired, foreign host | REQ-QP08 |
| `PUT` / `DELETE` (phase 2) | `/api/communication/poll-links/{token}/answer` → `communication.polls.answer_by_link` / `withdraw_answer` | none (sessionless) | `{ optionIds }` | 200 `{ poll }` | 404 (also when the link's person can no longer read the thread); 409 closed; 422; rate limited like declaration links | REQ-QP08 |

Commands are not undoable; `communication.polls.answer*` and `close` log ids only (no free text), and the create and reply commands keep `replayable: false` (lesson `command-input-with-secrets-is-not-replayable`). Idempotency: answer = upsert on (`poll_id`, `person_id`); close = version check; the personal link's answer is the same upsert with `via = link`.

## Events, Jobs, Notifications, and Cross-Module Flows

| Trigger | Producer | Consumer | Side effect | Retry / idempotency / audit behavior |
|---|---|---|---|---|
| message with poll created | `communication.threads.create` / `reply` | foundation dispatch (post-commit) | the existing `communication.announcement` (new thread) or `communication.reply` (staff message) in-app notice and e-mail, with `poll` params (question, answer labels); phase 2: one poll link per e-mail recipient, raw token only in the delivery's encrypted secret | existing idempotency key `communication:thread:<messageId>`; no new notice per answer |
| `communication.poll.closed` | `communication.polls.close` | phase 3 subscriber | in-app notice `communication.poll_closed` to the author (not when the author closed it) | `closed_notice_sent_at` guards a second notice |
| club job `communication:polls` (phase 1; hourly) | club job registry (`lib/club-jobs.ts`) | `communication` | once a day: purge answers 180 days after close, writing `final_counts` first; phase 2: purge dead poll links (R9); phase 3, every run: the closing notice for polls whose `closes_at` passed within the last day and `closed_notice_sent_at` is null | per-club, idempotent; raises `SWEEP_SCHEDULES` (and `CLUB_JOBS` when set up by `set-up-club`) in `ISSUE-629-retire-club-schedules.spec.ts` in the same PR |
| person erasure | `people.persons.anonymize` / `delete` | `people.departure.communication` (new contributor, `erase`) | deletes the person's answers and poll links; `hasHistory` false, so answers never block deleting a mistaken person | same transaction as the erasure |
| person data export | `people.dataExport.communication` | — | adds `pollAnswers[{ threadSubject, question, answers[labels], answeredAt, via }]` | read-only |

Web push: `communication.announcement` already maps to category `messages`; phase 3 registers `communication.poll_closed` in the same category through the push allow list (`channels: ['in_app']`, generic keys only).

## Security, Privacy, and Compliance

- **Authorization:** feature gates (`communication.post`, `communication.view`) plus the thread scope's read rule per request; staff-only results and close follow the existing deliveries and delete rules; no role-name checks.
- **Tenant isolation:** every query narrowed to the session's tenant and organization; a poll of another club, or of a thread the person cannot read, answers 404. Isolation probes in `inventory/communication.json` for every new route and method, with seeded polls in `seed-communication.ts`.
- **Sensitive data:** question and labels encrypted; answers are choices among the club's own labels, not free text; names shown only to the poll's staff (or, under `pollAnswerNames = addressed`, adults' names to addressed adults, announced on the poll before answering; never children's names or family context). Export and erasure as above; retention R9 and the new answers row.
- **Abuse and failure modes:** token enumeration (SHA-256 hash, 32-byte tokens, rate limit as declaration links); replay of a link after close (409); GET of a link never answers (e-mail scanners follow links); concurrent answers (unique key); a person leaving the group keeps their earlier answer but can no longer answer, in the app or by link (both commands re-check `visibleHeader` for the person); a lapsed club (read-only) refuses answers through the existing interceptor.

## Integration Coverage

| Test ID | Level | Setup / fixture | Actions | Assertions | Requirement IDs |
|---|---|---|---|---|---|
| TEST-QP01 | integration | club, group with coach, two guardians, one adult member | coach posts an announcement with a poll (API); a coach who is not the thread author posts a staff message with a poll; a member tries to add a poll to a reply; `POST /api/communication/direct` with `poll` | 201 with poll (announcement and reply notices carry it); 422 `poll_not_allowed_here`; the direct body rejects `poll` (422); field errors for 1 answer, 7 answers, duplicate, past closing time | REQ-QP01 |
| TEST-QP02 | integration | as TEST-QP01 | guardian answers, changes, withdraws (single); adult member answers several on a multiple poll | one row per person; counts in `GET /threads/{id}` for both guardians; no extra notification rows after answers | REQ-QP02, REQ-QP07 |
| TEST-QP03 | integration | as TEST-QP01 | guardian reads results; the coach who posted the poll in a reply (not the thread author) reads results | guardian 403 (no toast path, `nullWhenForbidden`); coach sees names and the not-answered list, which holds no child without an own account | REQ-QP03 |
| TEST-QP04 | integration | poll with `closes_at` in the past (set through the seed), two open | answer the first; coach closes the second twice with the same version; the coordinator marks the thread of the third as a case | 409 `poll_closed`; second close 409; the case closes the third; counts kept | REQ-QP04 |
| TEST-QP05 | integration | session thread, declarations seeded | post a poll, answer it | declarations unchanged (row count and values); composer note shown | REQ-QP05 |
| TEST-QP06 | security | `ISSUE-628-cross-club-isolation` probes | club A reads, answers, closes club B poll ids | 404 on every new route | REQ-QP06 |
| TEST-QP07 | integration | poll with answers | person data export; erasure of the answering guardian; `club_core export-club` | export lists the answers; erasure removes rows; export-club includes the poll tables | REQ-QP06 |
| TEST-QP08 | UI | coach, guardian | browser at 375 and 320 px, `pl` and `en`, light and dark: compose, answer by keyboard and tap, change, results sheet, close | states render, axe clean, no overflow, focus returns, live region announces | REQ-QP01–REQ-QP04 |
| TEST-QP09 | integration + UI (phase 2) | guardian without account, e-mail captured | open the e-mail link, send, change, withdraw; link after close; link after the guardian left the group; unknown token; a foreign club host; purge 31 days after expiry | answer with `via = link`; GET never answers; 409 after close; 404 for left, dead and foreign; the link row is gone after the purge | REQ-QP08 |
| TEST-QP10 | integration | poll closed 181 days ago, another 179 days ago (seed) | run `communication:polls` for the club | the first's answers gone with `final_counts` kept, the second's kept; `ISSUE-629` schedules count raised | REQ-QP09 |
| TEST-QP11 | integration (phase 3) | poll closing by time, poll closed by the author | run the job; close command | one `communication.poll_closed` notice for the first, none for the second, no second notice on a rerun | REQ-QP10 |
| TEST-QP12 | integration + UI (phase 3) | club with `pollAnswerNames = addressed` | guardian opens poll and results | notice above the answers; adults' names visible, no child names, no family context, no not-answered list | REQ-QP11 |

## Implementation Phases

### Phase 1 — The poll in a thread, answered in the app

- **Depends on:** Q-QP01, Q-QP02, Q-QP10 approved.
- **Outcome:** staff ask a question in any announcement thread; members with an account answer in one tap and see counts; staff see names and close.
- **Why this order / value delivered:** the core loop; clubs with accounts stop polling in the chat.
- **Deliverables:** entities and migration for `communication_polls`, `communication_poll_options`, `communication_poll_answers`; `lib/polls.ts` (validation, state, counts; 100 % unit coverage); additive `poll` in the create/reply commands and routes; the answer, withdraw, close commands and routes; closing open polls in `mark_case`; results route; `messages[].poll` in the thread read; poll card, composer section and results sheet; `communication.announcement` and `communication.reply` params with the question (no links yet: account holders open the thread); share text `messageId` and line; data export addition; departure contributor `people.departure.communication`; `COMMUNICATION_CLUB_TABLES`; the club job `communication:polls` with the name purge, its retention row and the `ISSUE-629` counts; isolation probes and seed; i18n `en`/`pl`.
- **Independent slices / estimated commits:** (a) data + lib + commands; (b) routes + isolation; (c) UI; (d) export/erasure/club tables; (e) the purge job — about 6 commits.
- **Requirements closed:** REQ-QP01–REQ-QP07, REQ-QP09
- **Tests:** TEST-QP01–TEST-QP08, TEST-QP10
- **Validation:** `yarn generate`, `yarn db:generate` (reviewed, not applied), `yarn verify`, `yarn test:integration:vereino --filter TEST-QP0N` per test.
- **Exit gate:** the journeys J-QP01–J-QP03 work end to end in the browser in both languages, light and dark, 320/375 px; isolation probes pass; the job run purges old names; `ISSUE-629` passes.

### Phase 2 — The personal link

- **Depends on:** Phase 1 exit gate; Q-QP03 approved.
- **Outcome:** guardians without an account answer from the e-mail in two taps; dead links are purged.
- **Why this order / value delivered:** most guardians start without an account; this is what moves the chat's poll into Vereino for them.
- **Deliverables:** `communication_poll_links` and migration; `services/poll-links.ts` on `TokenLinkService`; the `AGENTS.md` exception text; e-mail params with one link per answer; `/club/poll/[token]` page and the two sessionless routes with isolation probes; the link purge step in `communication:polls`; the R9 row.
- **Independent slices / estimated commits:** links + routes; page; purge step — about 4 commits.
- **Requirements closed:** REQ-QP08
- **Tests:** TEST-QP09
- **Validation:** as phase 1.
- **Exit gate:** J-QP04 works from a captured e-mail in both languages; the job run purges dead links.

### Phase 3 — Closing notice and names for guardians

- **Depends on:** Phase 1 exit gate (the job); Q-QP04 and L-QP01 (for the setting) answered.
- **Outcome:** the author learns the result without checking; a club may show names to everyone addressed.
- **Why this order / value delivered:** convenience and club choice on top of a working poll.
- **Deliverables:** notification type `communication.poll_closed` with push allow-list entry; subscriber on `communication.poll.closed` and the hourly job step for time-based closes; `club_core` column `poll_answer_names` with its setting, validation and settings field; the poll card notice and adults' names under `addressed`.
- **Independent slices / estimated commits:** notice; setting — about 3 commits.
- **Requirements closed:** REQ-QP10, REQ-QP11
- **Tests:** TEST-QP11, TEST-QP12
- **Validation:** as phase 1.
- **Exit gate:** one notice per closed poll on a real run; the setting switches names on and off in the browser.

## Requirement Traceability

| Requirement | Journey / surface | Data/API/event contracts | Phase | Tests | Acceptance criterion |
|---|---|---|---|---|---|
| REQ-QP01 | J-QP01, composer | `communication_polls`, `_options`; `POST /threads`, `POST …/replies` | Phase 1 | TEST-QP01, TEST-QP08 | AC-QP01 |
| REQ-QP02 | J-QP02, poll card | `communication_poll_answers`; `PUT`/`DELETE …/answer`; `GET /threads/{id}` | Phase 1 | TEST-QP02, TEST-QP08 | AC-QP02 |
| REQ-QP03 | J-QP03, results sheet | `GET …/results` | Phase 1 | TEST-QP03, TEST-QP08 | AC-QP03 |
| REQ-QP04 | J-QP02, J-QP03 | `POST …/close`, `pollState` | Phase 1 | TEST-QP04, TEST-QP08 | AC-QP04 |
| REQ-QP05 | composer note | no `activities` seam | Phase 1 | TEST-QP05 | AC-QP05 |
| REQ-QP06 | — | club tables, export, departure contributor, isolation probes | Phase 1 | TEST-QP06, TEST-QP07 | AC-QP06 |
| REQ-QP07 | J-QP01 | template params (`announcement`, `reply`), share text `messageId` | Phase 1 | TEST-QP01, TEST-QP02 | AC-QP07 |
| REQ-QP08 | J-QP04, `/club/poll/[token]` | `communication_poll_links`, token routes, link purge | Phase 2 | TEST-QP09 | AC-QP08 |
| REQ-QP09 | — | job `communication:polls`, `final_counts`, retention | Phase 1 | TEST-QP10 | AC-QP09 |
| REQ-QP10 | J-QP03 step 3 | `communication.poll_closed`, event `communication.poll.closed` | Phase 3 | TEST-QP11 | AC-QP10 |
| REQ-QP11 | poll card, settings | `pollAnswerNames` | Phase 3 | TEST-QP12 | AC-QP11 |

## Rollout, Migration, and Rollback

- **Migrations:** one additive migration per phase in `communication` (phase 1: three tables; phase 2: one table), one additive column in `club_core` (phase 3). Generated with `yarn db:generate`, reviewed, applied by the owner's deploy only.
- **Rollout:** no feature flag; the "Add a poll" section appears for the people who may announce. Old clients ignore the additive fields.
- **Rollback:** reverting a phase's code leaves its tables unused (they are additive and listed in the club tables, so export and deletion still work); the `communication:polls` job is retired with `foundation retire-club-schedules` if phase 1 is reverted; nothing else reads polls.
- **Observability:** the job logs counts per club; poll counts per club can join the operator usage statistics later (not in scope).

## Risks and Tradeoffs

| Risk / tradeoff | Impact | Mitigation / detection | Residual risk |
|---|---|---|---|
| Coaches use a poll for attendance ("who comes on Saturday?") | declarations and the poll disagree; lifts and squads read declarations only | composer note in session/activity threads; no attendance seam; sample of poll questions in the leading indicators | some coaches will still do it |
| Per-person answers double-count families | a family of two guardians answers twice | stated on the poll ("each person answers"); staff names show it; Q-QP07 | accepted for "which day suits" questions |
| Names visible to guardians (phase 3 setting) | opinions of guardians become visible to others; children could be identified through family context | default `staff`; adults' names only, no family context, no not-answered list; notice before answering; lawyer item L-QP01 | depends on the lawyer's answer |
| E-mail scanners follow links | answers recorded without the guardian | GET never answers; only the button's PUT does | none |
| Large group thread (club-wide, 300 addressed) | counts and not-answered list get heavy | counts by one grouped query; not-answered from the thread participants, paginated in the sheet | — |
| A person leaves the thread | their answer stays counted | answers kept until close + 180 days; erasure removes them | accepted |
| Sessionless lookup widens the system-scope list | more surface for cross-tenant reads | one index-backed read of a hash, narrowed at once, host must match (TEST-QP09) | the approved pattern of D-024/Q-IL05 |

## Acceptance Criteria

- [ ] **AC-QP01** — A coach of a group posts an announcement with a poll (2–6 answers, one or several, optional close) from the phone; a member cannot add one to a reply; invalid input is marked at its field.
- [ ] **AC-QP02** — A guardian with an account answers in one tap, changes and withdraws the answer before the close, and sees the counts; only one answer row exists per person.
- [ ] **AC-QP03** — The poll's staff (including a coach who posted it in a reply) see names per answer and the not-answered list; a guardian gets no names (with `pollAnswerNames = staff`).
- [ ] **AC-QP04** — A poll closes at its closing time, by the author, coordinator or admin, or when its thread becomes a case; answers after the close are refused with 409.
- [ ] **AC-QP05** — Posting and answering a poll in a session thread leaves every declaration unchanged.
- [ ] **AC-QP06** — Every new route answers 404 for a club B id; a person's answers are in their data export and are removed by their erasure; `export-club`/`delete-club` cover the poll tables.
- [ ] **AC-QP07** — The announcement notice and e-mail carry the question; no notification is created per answer; the share text contains the question.
- [ ] **AC-QP08** — A guardian without an account answers from the e-mail link in two taps; opening the link alone records nothing; a guardian who left the group cannot answer; dead links are gone 30 days after expiry.
- [ ] **AC-QP09** — Names are gone 180 days after close, with the final counts kept.
- [ ] **AC-QP10** — The author gets exactly one closing notice per poll closed by time or by someone else.
- [ ] **AC-QP11** — With `pollAnswerNames = addressed` guardians see adults' names (no children, no family context) and the poll says so before they answer.
- [ ] Every listed member surface uses the canonical `@vereino/ui` components, semantic tokens and complete loading, empty, error, conflict, keyboard, accessibility, responsive, light-mode and dark-mode states.
- [ ] Every affected API and UI path has self-contained integration coverage and `yarn verify` passes.

## Final Compliance Report

| Check | Status | Evidence / resolution |
|---|---|---|
| Applicable `AGENTS.md` files and routed guides/skills reviewed | pass | `AGENTS.md` (system-scope list, club tables, club jobs, isolation, 403 toast rule, required fields), `.ai/guides/spec-delivery.md`, `.ai/guides/backend-ui.md` (member pages), match call-up and new app style specs |
| Data models, APIs, events, UI, and tests are internally consistent | pass | Requirement Traceability rows; fresh-context review findings of 2027-01-01 applied (reply template, poll staff rule, read rule, share text, case, link re-check, retention in phase 1) |
| Every workflow completes end to end without a catch-all integration phase | pass | J-QP01–J-QP04 map to phases 1–2; phase 3 adds independent conveniences |
| Platform-native reuse and extension points were chosen before custom code | pass | Reuse and Ownership Map |
| UI contracts identify references, canonical components, and theme/state coverage | pass | UI and Interaction Contracts, mockups |
| Every phase has dependencies, bounded slices, tests, value, and an observable exit gate | pass | Implementation Phases |

Verdict: `Blocked — Ask First items Q-QP01 to Q-QP04, the questions Q-QP05 to Q-QP12 and the lawyer item L-QP01 (phase 3) await the owner`.

## Open Questions

Each question carries the recommended answer; the spec is written under those answers.

| ID | Question | Owner | Blocking? | Resolution / decision date |
|---|---|---|---|---|
| Q-QP01 | ⚠ **Ask First:** add the tables `communication_polls`, `communication_poll_options` and `communication_poll_answers` to `communication` with one additive migration (DD-QP01, DD-QP04)? | Władek Kuć | phase 1 | pending — **recommended: yes**, in `communication`, no new module |
| Q-QP02 | ⚠ **Ask First:** add the routes `PUT`/`DELETE /api/communication/polls/{id}/answer`, `GET …/results`, `POST …/close`, the commands `communication.polls.answer`, `withdraw_answer`, `close`, the event `communication.poll.closed`, and the daily club job `communication:polls`, closing open polls in `mark_case`, and the additive fields `poll` (create/reply bodies, thread read, the `announcement` and `reply` e-mail params) and `messageId` with the question line in the share text? | Władek Kuć | phase 1 | pending — **recommended: yes**, as specified |
| Q-QP03 | ⚠ **Ask First:** the personal link: table `communication_poll_links`, the sessionless routes `GET /api/communication/poll-links/{token}` and `PUT`/`DELETE …/answer`, the page `/club/poll/[token]`, a new entry in the `AGENTS.md` system-scope list for the token-hash lookup, and the link purge step in `communication:polls`? | Władek Kuć | phase 2 | pending — **recommended: yes**; same pattern as declaration links (R9, Q-IL05) |
| Q-QP04 | ⚠ **Ask First:** the notification type `communication.poll_closed` (in-app, push category `messages`, author only) and the club setting `pollAnswerNames` (`staff` default or `addressed`) with its `club_core` column? | Władek Kuć | phase 3 | pending — **recommended: yes** for both; drop phase 3 entirely if neither is wanted |
| Q-QP05 | May polls go into every announcement scope (club, section, group, activity, session) or only group and session threads? | Władek Kuć | phase 1 | pending — **recommended: every announcement scope** except direct and case threads (DD-QP03) |
| Q-QP06 | A separate feature `communication.polls.manage` for creating polls? | Władek Kuć | phase 1 | pending — **recommended: no**; `communication.post` plus `POSTING_KINDS` (DD-QP03) |
| Q-QP07 | Does each guardian answer for themselves, or one answer per family or child? | Władek Kuć | phase 1 | pending — **recommended: each person answers for themselves** (DD-QP05) |
| Q-QP08 | Do the addressed people see the counts before they answer? | Władek Kuć | phase 1 | pending — **recommended: yes**, always (DD-QP08) |
| Q-QP09 | Can a poll be edited after posting? | Władek Kuć | phase 1 | pending — **recommended: no**; delete and post again (DD-QP06) |
| Q-QP10 | How long are the names behind answers kept? | Władek Kuć | phase 1 | pending — **recommended: 180 days after the close**, then only the counts (REQ-QP09) |
| Q-QP11 | Reminders to people who have not answered? | Władek Kuć | no | pending — **recommended: no**, later question; staff see the not-answered list |
| Q-QP12 | Keep phase 3 (closing notice, `pollAnswerNames`) in this spec or split it into a follow-up spec? | Władek Kuć | phase 3 | pending — **recommended: keep it here as an optional last phase**; the owner may drop it through Q-QP04 without touching phases 1–2 |
| L-QP01 | ⚠ Lawyer (light, batched): may a club show adults' poll answers by name (no children, no family context) to the other addressed adults with a notice before answering, without a separate consent (phase 3 setting)? | lawyer via Władek Kuć | phase 3 | open — recommended to add to the batched lawyer list; the default `staff` needs no answer |

## Changelog

Each change is its own file in `.ai/specs/changelog/2027-01-01-vereino-quick-poll-in-thread/` (`YYYY-MM-DD-<slug>.md`, one `| date | change |` row). Never add rows to this section.
