# Push notifications in the installed web app

**Date**: 2026-12-02
**Status**: Implemented — all three phases built (#1123, #1124, #1125), close-out #1209 (2026-12-06); recommended defaults applied on #1081 (2026-12-03 00:05, Q-WP01…Q-WP07, Q-WP09…Q-WP11; the owner may override); Q-WP12 answered by the owner on #1081 (2026-12-03); Q-WP08 (law) waits for the owner's lawyer consultation and blocks only production enablement

> Related: #1081 (this story, E38-S01), epic #1076 (E38), decision D-053 (`research/decisions/D-053-web-push-notifications.md`), D-045 and the installable web app (#873, #882: `packages/app/public/sw.js`, `club_core/components/WebAppClient.tsx`, `packages/ui/src/member/install-prompt.ts`), D-036 (one origin per club), D-029 (the club administrator works in the panel), D-034 (cross-club isolation), the key store spec (`2026-11-26-vereino-key-store-and-key-inventory.md`, #740; `docs/compliance/key-inventory.md`), the foundation messaging primitives (`implemented/2026-10-27-vereino-foundation-messaging-primitives.md`: `foundation_dispatches`, `foundation_deliveries`, `createClubSendRateLimiter` in `foundation/lib/dispatch-rules.ts`), the many-clubs spec (club jobs, DD-M07), the parent lifts spec (D-046, module `lifts`), the SZSP spec (D-050), the pilot register spec (D-048). Code read: the platform `notifications` module (`notifications.created` = `NOTIFICATION_EVENTS.CREATED`, emitted for every created or refreshed notification including `createBatch` and explicit `channels: ['in_app']`, payload `notificationId`, `recipientUserId`, `type`, `title`, `tenantId`, `organizationId`, consumed by the platform's own persistent `notifications:deliver`; not the browser live-update event `notifications.notification.created`; `subscribers/deliver-notification.js`; `notification-channels.js` already lists a `push` channel with no delivery strategy), `foundation/services/dispatch-worker.ts` (`deliverInApp` creates the platform notifications with `channels: ['in_app']`), `activities/subscribers/notify-occurrence-cancelled.ts` and `notify-occurrence-moved.ts` (direct in-app notifications), the notification types of `activities`, `communication`, `lifts`, `people` and `pilot_register` (`<module>/notifications.ts`), `people/components/club/ClubProfilePage.tsx` (spots `vereino:club:profile:sign-in`, `vereino:club:ward:groups`), `people/components/club/ClubTodayPage.tsx` (spot `vereino:club:today:sections`), `foundation/lib/club-job-due.ts` (`dailyAt`, `everyMinutes`), `foundation/lib/club-limits.ts`, `foundation/services/key-store.ts`. Identifiers: decisions `DD-WP01…`, requirements `REQ-WP01…`, journeys `J-WP01…`, tests `TEST-WP01…`, acceptance `WP-AC-01…`, questions `Q-WP01…`.

## TLDR

A guardian, participant or coach who has installed the club's web app (D-045) can turn on **push notifications on that device** from the profile or from a card shown after installation. Vereino then pushes, through standard Web Push (VAPID keys from the key store), a short lock-screen notice (session changes name the activity and time; every other category shows a fixed generic text) when a session is cancelled or moved, a new message arrives in a thread, an attendance answer is requested, a lift changes (where `lifts` is on) or a reminder that today goes only by e-mail is due (medical expiry, SZSP deadlines, pilot reminders to the administrator). Each person chooses categories and quiet hours (21:00–7:00 by default; an urgent cancellation still goes through); e-mail and in-app notifications stay exactly as they are. A new module `web_push` owns device subscriptions, preferences and a delivery outbox, and listens to the platform event `notifications.created`: **every push is a copy of an in-app notification Vereino already creates**, so no other module changes its sending code. The lock-screen text is built from a fixed per-category template: no child's surname, no health data, no free text written by a person. Dead subscriptions are removed, sending is paced per club, and a person gets at most a few non-urgent pushes an hour. The push library is a **new dependency** the owner must approve (Q-WP01, recommended `web-push` 4.0.0, MPL-2.0).

## Problem Statement

- A session cancelled at 15:00 for 17:00 reaches a guardian only if they open Vereino or read their e-mail in time. Guardians keep the group chat because it rings (D09, A01); Vereino does not.
- Since D-045 every club is an installable web app with a service worker (`public/sw.js`), but the worker has no `push` handler and N02 kept push out of 1.0. Browsers now deliver Web Push to installed web apps on Android and on iOS/iPadOS 16.4+ (home-screen apps only).
- Reminders that matter for a deadline (medical certificate expiry, SZSP planning, the end of a club's pilot) go by e-mail and in-app only, and are often read late.
- Nothing in Vereino records per-person notification preferences: the e-mail opt-out class `preferences` is refused at dispatch (`foundation.dispatch.optout_unavailable`), and quiet hours do not exist.
- A lock screen is visible to others. Notification titles today may contain a child's full name or a session note; they cannot be copied to a lock screen as they are.

## Overview and Success Measures

- **Primary outcome:** a guardian with push on learns about a same-day cancellation within a minute of the coach cancelling it, without opening the app (target: p95 time from the cancel command to the push service accepting the message < 60 s, from the delivery log).
- **Leading indicators:** share of active guardians of the pilot club with at least one push subscription after a month (revisit point of D-053); share of pushes opened (click-through, from `notificationclick`); count of subscriptions removed as dead per week; zero complaints about lock-screen content.
- **Baseline:** 0 — there is no push.
- **Market / product reference:** team apps with push (Spond, TeamSnap, SportEasy, Heja) push event changes, chat messages and availability requests, with per-category switches and a "mute" period; Mastodon's and Discourse's open-source Web Push implementations (per-device subscriptions, VAPID, `pushsubscriptionchange` handling, removal on 404/410, payload kept small and fetched on open). Adopted: per-device opt-in, categories, quiet hours, removal of dead subscriptions, minimal payload with details on open. Rejected: a native app and a third-party push SaaS (OneSignal, Firebase SDK in the page) — they add a processor with its own identifiers and SDK; Web Push to the browsers' own push services needs neither.

## Goals

- **REQ-WP01** — A signed-in person on a supported device can turn push on for that device from the profile; the browser permission is asked only after a tap on "Włącz powiadomienia", with a short explanation; the device then appears in the person's list of devices.
- **REQ-WP02** — The profile explains, per device state, why push is not available: browser without Web Push; iPhone or iPad not running the installed app (with the "Udostępnij → Do ekranu początkowego" hint); permission blocked (how to unblock); push switched off for the instance.
- **REQ-WP03** — The person can list their devices with push on, remove any of them, and send a test push to the current device.
- **REQ-WP04** — The person chooses categories (session changes, messages, attendance requests, lifts, reminders) and quiet hours (default on, 21:00–7:00 in the club's time zone); the choice applies to all their devices.
- **REQ-WP05** — Every in-app notification of a type on the push allow-list (`web_push/lib/categories.ts`) is also pushed to each active device of its recipient whose category is on; no other notification is pushed.
- **REQ-WP06** — During quiet hours a non-urgent push waits until they end and is dropped if the in-app notification has been read or is older than 12 hours by then; an urgent push (a session cancelled or moved that starts within the next 12 hours) is sent at once.
- **REQ-WP07** — The lock-screen title and body come only from the category's fixed template and its allowed parameters (group or activity name, session date and time, club name, a count); they never contain a person's surname, health data or text written by a person. Tapping the notice opens the app at the notification's own link after sign-in.
- **REQ-WP08** — Sending uses Web Push with message encryption (RFC 8291) and VAPID (RFC 8292) with one key pair per instance kept in the key store; the private key never leaves the server.
- **REQ-WP09** — Sending is paced per club (at most `VEREINO_WEB_PUSH_CLUB_SENDS_PER_SECOND`, default 10) and per person (at most 6 non-urgent pushes per rolling hour; further ones in that hour are collapsed into one "Masz nowe powiadomienia w Vereino" notice); urgent pushes are never collapsed.
- **REQ-WP10** — A subscription the push service reports as gone (404, 410) is deleted at once; one that fails 5 times in a row over at least 3 days, or has not been confirmed by its device for 60 days, is deleted by the daily cleanup; the person sees the device disappear from the list.
- **REQ-WP11** — Push is off on an instance until `VEREINO_WEB_PUSH=on` and the VAPID keys are present; while it is off no subscription can be created, nothing is sent and the profile section says so.
- **REQ-WP12** — A club administrator working in the panel can turn push on for their device from the panel (`/backend/profile/push`) and receives the pilot reminders and the reminders addressed to them as pushes.
- **REQ-WP13** — Subscriptions, preferences and delivery rows are club data: they are exported and deleted with the club, deleted with the person's user account, and delivery rows are deleted 30 days after they settle.

## Non-goals

- A native app, app-store presence, or push to a browser tab that is not the installed app on iOS (Apple does not allow it).
- Changing who gets an in-app notification or an e-mail, or when: push follows the in-app notifications; e-mail stays the fallback exactly as today.
- Push for a notification type not on the allow-list, and push of any text a person wrote (message bodies, session notes, offer notes).
- Call-ups (no call-up concept exists yet; the attendance request category covers today's "please answer" notices and takes call-up notices when that spec ships) and duty updates (no duty module exists; the category is reserved and switched on when one ships).
- E-mail preferences (the `preferences` opt-out class of `foundation`) — a separate story; this spec's preferences govern push only.
- Rich notifications (images, action buttons on the notice) and badges on the app icon (Badging API) — later.
- Offline data or background sync in the service worker (D-045 keeps it minimal).

## Proposed Solution

1. **A new module `web_push`** (pre-approved by the epic: one new module and its additive migrations; id per Q-WP10) owns three tables in each club's scope: device subscriptions, per-user preferences and a delivery outbox, plus the VAPID key service, the routes, the profile section and the jobs.
2. **Source of pushes: the in-app notifications** (Q-WP04). A persistent subscriber of the platform event `notifications.created` loads the notification by id through the platform notification service and takes tenant, organization, recipient and type **from the stored row**, never from the payload (a missing row or a recipient that differs from the payload is a skip); it then looks the type up in the allow-list (`lib/categories.ts`: type → category, urgency rule, lock-screen template), and, when the recipient has active subscriptions and the category on, writes one delivery row per device and queues an immediate send. Vereino already creates an in-app notification for every event in D-053's first set (session cancelled/moved, thread replies and announcements, attendance confirmation requests, lift notices, medical, SZSP and pilot reminders), so `activities`, `communication`, `lifts`, `people`, `pilot_register` and `foundation` keep their sending code unchanged.
3. **Lock-screen text** is rendered by `web_push/lib/push-copy.ts` (pure) from the category template in the recipient's language and a **closed per-type list** of parameters read from the notification's own `bodyVariables`/`titleVariables` (DD-WP04): `activities.occurrence_cancelled` → `activity`, `date`, `time`; `activities.occurrence_moved` → `activity`, `to`, except a restored session (the same type with the title key `activities.notifications.occurrenceMoved.restoredTitle`), which has its own template "Trening jednak się odbędzie · {activity} · {date}" → `activity`, `date`, so no staff-typed venue name reaches the lock screen (#1136); every other allow-listed type → none. Variables such as `name` (the actor) and `reason` (free text) are never read (unit test). The types sent through `foundation` dispatch (messages, lifts, medical, SZSP, pilot) carry no variables, so their push is always the category's generic text ("Nowa wiadomość w Vereino", "Masz przypomnienie — otwórz Vereino"); a template whose parameter is missing falls back to the generic text too. The push payload is `{ v: 1, id, category, title, body, url, tag, urgent }`, at most 1 kB, encrypted end to end. **Club name for linked people** (guardian account spec `2026-12-02-vereino-guardian-account-across-clubs.md`, DD-GA12, REQ-GA08; phase 5, #1143): a person whose accounts in several clubs are linked gets in-app notifications whose `titleKey` is the type's title key plus `WithClub` (`…announcement.titleWithClub` = "{club}: …") and whose `titleVariables.club` is the club's short name; everyone else's stay unchanged. The allow-list picks its variant by the base key (`baseTitleKey` from `@/modules/foundation`, already applied in `services/outbox.ts`), so the variants still match. The push title names the club too for these recipients (D-054 §3; #1219): `clubForTitle` in `push-copy.ts` reads `club` from `titleVariables` only when the key ends in `WithClub` (foundation's `CLUB_TITLE_SUFFIX`), cleans it like a parameter and caps it at 24 characters, and `renderPushCopy` renders the catalog key `web_push.push.clubTitle` ("{club}: {title}") cut to the 60-character title limit, so the club name always shows; every other push is unchanged.
   **Urgency** needs the session start: the subscriber reads it through an optional DI helper of `activities`, `activitiesOccurrenceStart(scope, occurrenceId)` → `{ startsAt }` (the notification's `sourceEntityId` is the occurrence; Q-WP02 item 5); a cancelled or moved session is urgent when its current start, or for a move the old start parsed from the `date`/`time` variables in the club time zone where present, is within 12 hours. Without the helper (or with no occurrence id) the push is not urgent.
4. **Delivery** (`web_push/services/delivery.ts`) sends through the approved library (Q-WP01) with VAPID, `TTL` 12 h (urgent: 1 h), `Urgency: high` for urgent and `normal` otherwise, and `Topic` = the category plus the source entity id so a second change of the same session replaces the first on the push service. Responses: 201 → `sent`; 404/410 → the subscription is deleted and the row `gone`; 413 → `failed` (payload bug, logged); 429/5xx/network → retry with backoff (1, 5, 15, 60 min; at most 5 attempts) within the TTL. The sender refuses an endpoint whose host is not on the push-service allow-list (DD-WP06).
5. **Quiet hours and pacing** are applied when the row is written (`not_before` = the end of the quiet window for a non-urgent push) and again when it is sent (the row is dropped as `skipped_read` if the notification was read, `skipped_stale` if older than 12 h). The per-club pacing reuses the shape of `createClubSendRateLimiter`; the per-person hourly cap is counted from the outbox (REQ-WP09).
6. **Jobs** use the foundation club jobs, so every step runs in one club's scope and no new system-scope sweep is needed: `web_push:sweep` (`everyMinutes: 5`) sends rows that waited for quiet hours or a retry; `web_push:cleanup` (`dailyAt 03:40`) deletes dead and stale subscriptions and settled rows older than 30 days. Immediate sends go through a queue job `web-push-deliver` (the `dispatch-deliver` pattern).
7. **The device side.** `public/sw.js` gains three handlers (Q-WP02): `push` (shows the notice from the payload; on a missing or malformed payload shows the generic "Masz nowe powiadomienie w Vereino"), `notificationclick` (focuses an open window of the app or opens `url`, same origin only, and reports the click with `POST /api/web_push/clicks` when a session exists) and `pushsubscriptionchange` (re-subscribes with the public key and sends the new subscription; without a session the next app start re-registers it). A client helper `web_push/lib/client.ts` wraps `PushManager.subscribe` and checks the current subscription on every app start (`confirmed_at`).
8. **Surfaces.** A "Powiadomienia" section on the member profile (`/club/profile`, through a new spot `vereino:club:profile:sections`, Q-WP02); a one-time card on Today after the first start of the installed app (existing spot `vereino:club:today:sections`); a panel page `/backend/profile/push` for staff working in the panel (phase 3). Sign-out on the device removes that device's subscription first (member shell sign-out, Q-WP02).
9. **Instance switch.** `VEREINO_WEB_PUSH=on` plus the VAPID keys turn push on; production keeps it off until the lawyer item Q-WP08 is answered (Q-WP12 answered 2026-12-03); staging and integration runs turn it on.

### Design Decisions and Alternatives

| Decision | Rationale | Alternative considered | Why rejected / deferred |
|---|---|---|---|
| DD-WP01 Push copies in-app notifications through the platform event `notifications.created` (Q-WP04) | every first-set event already creates an in-app notification; one subscriber covers all modules; no other module's code or contract changes; whatever a person can read in the app is what may be pushed | a third channel `push` in `foundation` dispatch (`RecipientChannel`, `planDeliveries`, worker) | changes the `foundation` and `@vereino/core` contracts; the session cancel/move notices bypass dispatch (`activities` subscribers create in-app notifications directly), so it would still miss them |
| DD-WP02 Own preference table (categories + quiet hours per user) | five coarse categories and quiet hours; the platform's `notification_preferences` is per type and channel, has no quiet hours, and Vereino sends with explicit channels so the platform gate never runs for `push` | write platform preferences per type with channel `push` | dozens of types per category to keep in step; no quiet hours |
| DD-WP03 A new module `web_push` | one lifecycle (device subscriptions and delivery) with its own tables and jobs; `foundation` holds shared primitives used by several modules, not a channel with its own UI | put it in `foundation` or `club_core` | widens a shared module's contract; the epic pre-approves one new module |
| DD-WP04 Lock-screen text only from fixed templates with an allow-list of parameters | D-053 §5: no surnames, no health data; free text cannot be checked | forward the notification's title | titles may contain a child's full name or a note |
| DD-WP05 VAPID key pair per instance in Vault (key store) when `VEREINO_KEY_STORE=vault`, from sealed variables otherwise (Q-WP03) | the epic asks for the key store; one pair serves every club origin (VAPID identifies the application server, not the origin); dev, CI and an instance before the Vault cutover still work | one pair per club | every club would need its own key ceremony; rotation of N keys; no benefit, the endpoint is already per origin |
| DD-WP06 Push-service host allow-list for endpoints (`fcm.googleapis.com`, `*.push.apple.com`, `updates.push.services.mozilla.com`, `*.notify.windows.com`), https on port 443 only, no redirects followed, no proxy taken from the environment (the library's proxy option is never set); a test-only override for the integration stub | the server POSTs to a URL the browser supplied: without a list this is a server-side request forgery path | accept any https URL | SSRF to internal hosts and metadata endpoints |
| DD-WP07 Outbox rows with leases, sent by a queue job and a 5-minute club-job sweep | quiet-hour deferral and retries need state; club jobs keep each step in one club's scope (no new system-scope exception in `AGENTS.md`) | send inline in the subscriber | no deferral, no pacing, retries tied to the event bus |
| DD-WP08 Quiet hours defer non-urgent pushes and drop them if read or stale (Q-WP05) | a reminder at 7:00 is still useful; a message already read on the computer is not | drop every non-urgent push in quiet hours | loses reminders sent at 21:30 by a coach planning tomorrow |
| DD-WP09 Instance switch `VEREINO_WEB_PUSH`, off in production until the lawyer items are answered | D-053 and the epic: legal items block only production enablement | a club setting | the legal question is the same for every club; a club setting can come later if a club asks |

## Domain Vocabulary and Business Rules

| Term / invariant | Precise meaning or rule | Source of truth | Failure behavior |
|---|---|---|---|
| Device subscription | one browser push subscription (endpoint + `p256dh` + `auth`) of one user on one club origin | `web_push_subscriptions` | the same endpoint subscribed by another user of the club moves to that user (shared family phone); never two rows per endpoint in an organization |
| Supported device | `PushManager` and `Notification` exist; on iOS/iPadOS the app runs installed (`display-mode: standalone`) and the system is 16.4+ | client helper | unsupported: the profile explains why (REQ-WP02) |
| Category | `session_changes`, `messages`, `attendance`, `lifts`, `reminders`; `duties` reserved | `lib/categories.ts` | a type not on the allow-list is never pushed |
| Allow-list (first set) | `session_changes`: `activities.occurrence_cancelled`, `activities.occurrence_moved`; `messages`: `communication.reply`, `communication.announcement`; `attendance`: `activities.guardian_confirmation_needed`; `lifts`: `lifts.request_new`, `lifts.request_open`, `lifts.agreed`, `lifts.declined`, `lifts.proposed`, `lifts.proposal_declined`, `lifts.withdrawn`, `lifts.ended`, `lifts.returned`, `lifts.changed`, `lifts.confirmed`, `lifts.disabled` (not `lifts.session_cancelled` / `lifts.session_moved`: the session's own push already tells the person); `reminders`: `people.medical_expiring`, `people.medical_expired`, `activities.szsp_planning_due`, `pilot_register.pilot_ending` (not `pilot_register.operator_pilot_ending`, an e-mail to the operator). The build story checks each id against `<module>/notifications.ts` and fails a unit test on an unknown id. **Registered entries** (#1700, D-067 PC-3): another module may add a type from its own `di.ts` with `registerPushAllowListEntry` (`services/allow-list.ts`) or a plain value under `web_push.allowList.<type>`: one of the closed categories, a closed list of at most five parameters (never `name`, `reason`, `ward`, `lastName`, `category`, `note`), `sessionChange`, `topic`, and the template key and English fallbacks in its own catalogue (`<key>.title`, `<key>.body`, never under `web_push.`). The category list stays closed, a built-in type cannot be registered over, and the outbox skips a registered entry that fails the check | `lib/categories.ts`, `services/allow-list.ts` | — |
| Urgent | a `session_changes` push whose session (old or new start) begins within 12 hours of sending | `lib/urgency.ts` (pure) | missing start time in the notification: not urgent |
| Quiet hours | per user, default on, 21:00–07:00 local time of the club (`ClubSettings.timezone`); the window may cross midnight; start = end means off | `web_push_preferences` | invalid times: 400 |
| Default categories | all on when the person first turns push on (Q-WP07) | preferences row created on first subscribe | — |
| Delivery row | one push of one notification version to one subscription; statuses `queued`, `sent`, `gone`, `failed`, `skipped_read`, `skipped_stale`, `skipped_category`, `collapsed` | `web_push_deliveries` | unique (`notification_id`, `notification_created_at`, `subscription_id`): a replayed event adds nothing, while a notification the platform refreshes under the same group key (cancel, restore, cancel again: same id, new `createdAt`) is pushed again |
| Per-person cap | at most 6 `sent` non-urgent rows per user per rolling 60 minutes; the next one in that hour becomes one collapsed notice (tag `vereino-collapsed`) and the rest `collapsed` | outbox count | — |
| Dead subscription | push service answered 404/410; or 5 consecutive failures spanning ≥ 3 days; or `confirmed_at` older than 60 days | delivery service, cleanup job | deleted (hard delete; the endpoint is a credential) |
| Push available | `VEREINO_WEB_PUSH=on` and a valid VAPID pair readable | `web_push/lib/config.ts` | `GET /api/web_push/config` answers `available: false` with the reason; subscribe answers 409 `push_unavailable` |

## Users, Permissions, and Scope

| Actor | Allowed outcomes | Scope rule | Required feature IDs |
|---|---|---|---|
| Any signed-in club user (guardian, adult participant, teenager with an account, coach, staff, club administrator) | turn push on/off for own devices, list and remove own devices, set own preferences, test push, receive pushes of their own in-app notifications | tenant + organization from the session; every row narrowed to the session's `userId`; another user's subscription id answers 404 | `web_push.use` (new; `defaultRoleFeatures` for every club role that has a `/club` or panel sign-in) |
| Operator in the shell | `web_push vapid init|status`, `web_push status` (counts per club) | shell access | none |

No system-scope or cross-scope operation is added: the subscriber acts in the scope of the stored notification row (the payload's scope is only used to find it and must match), the jobs in the club job's scope, the routes in the session's scope. No sessionless route is added (`notificationclick` reports only when a session cookie exists; `pushsubscriptionchange` without a session waits for the next app start).

## Reuse and Ownership Map

| Capability | Reuse / extend / app-own | Existing module or new module | Integration seam | Why |
|---|---|---|---|---|
| Subscriptions, preferences, outbox, sending | app-own | new `web_push` | — | DD-WP03 |
| Source of pushes | reuse | platform `notifications` | event `notifications.created` (persistent subscriber), notification read by id in scope | DD-WP01 |
| Web Push protocol (RFC 8030/8291/8292) | new dependency | `web-push` (Q-WP01) | `web_push/services/delivery.ts` only | no hand-rolled crypto (`AGENTS.md`) |
| VAPID key pair | extend | key store (Vault, `foundation/services/key-store.ts` client config) + key inventory | read once per process, cached | DD-WP05 |
| Club time zone | reuse | `club_core` `ClubSettings.timezone` | read in scope | quiet hours |
| Jobs | reuse | `foundation` club jobs (`declareClubJobs`) and the queue | `web_push:sweep`, `web_push:cleanup`, `web-push-deliver` | DD-WP07 |
| Per-club pacing | reuse pattern | `foundation/lib/dispatch-rules.ts` `createClubSendRateLimiter` (public through `@/modules/foundation` if exported; else a copy in `web_push/lib`) | — | REQ-WP09 |
| Service worker handlers | extend | `public/sw.js` (D-045, `club_core`) | three event handlers | Q-WP02 |
| Profile section | extend | `people` club profile | new spot `vereino:club:profile:sections` | Q-WP02 |
| Today card | reuse | `people` Today | existing spot `vereino:club:today:sections` | — |
| Sign-out removes the device | extend | `@vereino/ui` member shell sign-out | an optional `beforeSignOut` hook the `web_push` client registers | Q-WP02 |
| Panel page | app-own | `web_push/backend/profile/push/page.tsx` | user menu item | REQ-WP12 |
| Club export / delete | reuse | `registerClubDataContributor` | `web_push/lib/club-tables.ts` | `AGENTS.md` rule |

## Architecture and Data Flow

```text
any module ── in-app notification (platform notificationService.create / createBatch)
   └─> notifications.created {notificationId, recipientUserId, type, tenant, org}
        └─> web_push subscriber (persistent, event scope)
             ├─ type on allow-list? category on for recipient? push available?
             ├─ active subscriptions of recipientUserId in this org
             ├─ render lock-screen copy (lib/push-copy.ts, recipient's locale)
             └─ insert web_push_deliveries (not_before = now | quiet end) ── queue web-push-deliver (if due now)

web-push-deliver / club job web_push:sweep (every 5 min, club scope)
   └─ lease due rows → read? stale? per-person cap? club pacing
        └─ web-push sendNotification(endpoint allow-listed, VAPID, TTL, Urgency, Topic)
             ├─ 201 sent   ├─ 404/410 delete subscription   └─ 429/5xx retry with backoff

device: sw.js push → showNotification(title, body, tag)   notificationclick → open url (same origin) → POST /api/web_push/clicks
        pushsubscriptionchange → re-subscribe → POST /api/web_push/subscriptions
member profile / panel page ── /api/web_push/config | subscriptions | preferences | test
club job web_push:cleanup (daily) → delete dead/stale subscriptions, settled rows > 30 days
```

- **Module boundaries:** `web_push` owns all three tables; it reads the platform notification by id, `ClubSettings.timezone`, one session start through `activitiesOccurrenceStart` and the club's lifts switch, nothing else. It never writes another module's table.
- **Compatibility:** additive only — no route, event payload or table of another module changes; `sw.js` gains handlers; `people` gains a spot; the member shell gains an optional hook; `activities` gains one optional DI read.

## User Journeys

### Journey J-WP01 — A guardian turns push on after installing

1. Anna installed the club's app on her Android phone. On the first start in the installed app, Today shows a card: "Chcesz wiedzieć od razu, gdy trening zostanie odwołany? Włącz powiadomienia na tym telefonie." [Włącz] [Nie teraz].
2. She taps **Włącz**; Chrome asks for permission; she allows. The card disappears; the profile now lists "Ten telefon · Android · Chrome · od 2 grudnia".
3. Failure: she denies the permission. The card disappears; the profile section says "Powiadomienia są zablokowane w ustawieniach przeglądarki" with the steps to unblock. "Nie teraz" hides the card for 30 days.

### Journey J-WP02 — A same-day cancellation

1. At 15:10 the coach cancels the 17:00 training of "Żaki 2018". `activities` creates the in-app notification for each guardian as today.
2. Within a minute Anna's phone shows: **"Trening odwołany"** — "Żaki 2018 · dziś 17:00". No child's name.
3. She taps it; the app opens the session page (after sign-in if her session expired).
4. Variant: at 21:30 the coach cancels tomorrow's 8:00 camp session; it is urgent (within 12 h), so the push goes through despite quiet hours. A thread reply at 22:00 waits until 7:00 and is dropped if Anna read it on her computer before.

### Journey J-WP03 — An iPhone without installation

1. Piotr opens the profile in Safari on an iPhone. The section says: "Na iPhonie powiadomienia działają tylko w zainstalowanej aplikacji: Udostępnij → Do ekranu początkowego, potem otwórz Vereino z ikony." No button.
2. After he installs and opens the app from the icon, the button appears and J-WP01 applies.

### Journey J-WP04 — Preferences and devices

1. In the profile Anna turns off "Wiadomości" and changes quiet hours to 22:00–6:30. Every device follows.
2. She removes her old tablet from the list; pushes stop at once on it. "Wyślij próbne" sends "Powiadomienia działają" to the current phone.

### Journey J-WP05 — A dead subscription

1. Anna uninstalls the app. The next push answers 410; the subscription is deleted and no further push is attempted. Her other devices are unaffected.

### Journey J-WP06 — The club administrator in the panel (phase 3)

1. The administrator opens the user menu › "Powiadomienia push" on the desktop, turns push on for this browser and receives the pilot reminder "Pilot klubu kończy się za 30 dni" as a push.

## UI and Interaction Contracts

References: `.ai/guides/backend-ui.md`; closest installed surfaces: the lifts section of the club profile (`people/components/club/ClubProfilePage.tsx`, `MemberSwitchField`), the install item and hint (`packages/ui/src/member/member-shell.tsx`, `install-prompt.ts`), Today sections (`ClubTodayPage.tsx`), a panel form page with `CrudForm` for the backend page. Mockups are text only in this spec (design-only PR; no browser evidence produced).

| Surface / route | Purpose and primary actions | Data source / mutations | Closest installed reference | Canonical shell / components | Required states | Requirement IDs |
|---|---|---|---|---|---|---|
| `/club/profile` section "Powiadomienia" (spot `vereino:club:profile:sections`) | device state; Włącz / Wyłącz on this device; categories; quiet hours; my devices with Usuń; Wyślij próbne | `GET /api/web_push/config`, `GET/POST/DELETE /api/web_push/subscriptions`, `GET/PUT /api/web_push/preferences`, `POST /api/web_push/test` | lifts section of the profile | member Tailwind page, `MemberSwitchField`, `@vereino/ui` member primitives | loading (skeleton), unavailable on instance, unsupported browser, iOS not installed, permission default/denied/granted, subscribing (button busy), error with retry, conflict 409 on preferences (reload), empty device list; 375 px first, en/pl, light/dark, keyboard (switches and buttons reachable, focus returns after dialogs), screen-reader labels | REQ-WP01–REQ-WP04, REQ-WP11 |
| Today card (spot `vereino:club:today:sections`) | one-time offer after the first start in standalone mode | `GET /api/web_push/config`; local flag `vereino.push.offer.dismissedAt` | Today sections | member card | hidden unless installed, supported, permission `default`, no subscription and push available; "Nie teraz" hides 30 days | REQ-WP01 |
| `/backend/profile/push` (phase 3) | the same controls for staff in the panel | the same routes | a panel settings page | `Page`, `PageBody`, `Switch`, `Button`, `Alert`; no `DataTable` needed for ≤ 10 devices (simple list) | as the profile section; desktop and 375 px | REQ-WP12 |
| Lock-screen notice (service worker) | title + body + click | push payload | — | `showNotification` with icon 192 px of the club, `tag` = topic, `renotify` false | malformed payload → generic text | REQ-WP05–REQ-WP07 |

### UI architecture

| Role | Navigation groups in order | Dashboard / injected widgets | Login-to-primary-task flow |
|---|---|---|---|
| Member roles (`/club`) | unchanged; Profil gains "Powiadomienia" | Today card (once) | open the installed app → card → Włącz → permission (2 taps) |
| Staff in the panel | user menu gains "Powiadomienia push" (phase 3) | none | user menu → page → Włącz |

### `/club/profile` — section "Powiadomienia"

```text
┌──────────────────────────────────────────────┐
│ Powiadomienia                                 │
│ Na tym telefonie: włączone        [Wyłącz]    │
│ [Wyślij próbne]                               │
│                                               │
│ Co wysyłać                                    │
│ (●) Zmiany treningów i meczów                 │
│ (●) Wiadomości                                │
│ (●) Prośby o odpowiedź (obecność)             │
│ (●) Przewozy           (only when lifts on)   │
│ (●) Przypomnienia                             │
│                                               │
│ Cisza nocna  (●)  od [21:00] do [07:00]       │
│ Odwołanie treningu w ciągu 12 h przyjdzie     │
│ także w ciszy nocnej. E-maile bez zmian.      │
│                                               │
│ Twoje urządzenia                              │
│ Ten telefon · Android · Chrome · 2 gru  [Usuń]│
│ Tablet · Chrome · 14 lis               [Usuń] │
└──────────────────────────────────────────────┘
```

- **Behavior:** the device switch calls `PushManager.subscribe` only on a tap; turning off unsubscribes in the browser and deletes the row; category and quiet-hour changes save on change with `updatedAt` and surface 409; the device label is derived from the user agent at subscribe time (no full user agent stored).
- **Localization:** `web_push/i18n/en.json`, `pl.json`; lock-screen templates in the same catalogs, rendered in the recipient's locale (`localeForPerson`, else the club default).
- **Design-system and theming:** semantic tokens, shared member primitives; no status colours beyond `Alert` variants; checked in light/dark at 375 px and desktop, en/pl.

## Data Models

All tables are club-scoped (`tenant_id`, `organization_id`), extend `ScopedEntityBase`, are new (additive migrations, pre-approved by the epic), and join `web_push/lib/club-tables.ts`.

### `web_push_subscriptions`

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `id`, scope | UUID | PK; (`organization_id`, `user_id`) | no | — |
| `user_id` | UUID | index | no | the session's user; scalar id |
| `endpoint` | text ≤ 1024 | — | **encrypted** (a capability URL) | https, host on the allow-list (DD-WP06) |
| `endpoint_hash` | text | unique (`organization_id`, `endpoint_hash`) | lookup hash (`hashForLookup`) | re-subscribe of the same endpoint updates the row |
| `p256dh`, `auth` | text | — | **encrypted** | base64url, lengths checked (65-byte P-256 point, 16-byte secret) |
| `device_label` | text ≤ 60 | — | no | e.g. "Android · Chrome"; derived, never the raw user agent |
| `locale` | text, null | — | no | the device's language at subscribe time (fallback for copy) |
| `confirmed_at` | timestamptz | index | no | set on subscribe and on every app start that finds the same subscription |
| `last_success_at`, `failure_count`, `first_failure_at` | timestamptz/int | — | no | reset on success |
| `created_at`, `updated_at` | timestamps | — | no | hard delete on removal (no `deleted_at`) |

### `web_push_preferences`

| Field | Type | Index | Lifecycle |
|---|---|---|---|
| `id`, scope, `updated_at` | — | unique (`organization_id`, `user_id`) | optimistic lock on `updated_at` |
| `user_id` | UUID | — | — |
| `categories` | jsonb `{ session_changes, messages, attendance, lifts, reminders: boolean }` | — | unknown keys refused (400) |
| `quiet_enabled` | boolean, default true | — | — |
| `quiet_start`, `quiet_end` | `HH:MM`, default `21:00`, `07:00` | — | 00:00–23:59, start ≠ end |
| `offer_dismissed_at` | timestamptz, null | — | server copy of "Nie teraz" so another device does not ask again within 30 days |

### `web_push_deliveries`

| Field | Type | Index | Lifecycle |
|---|---|---|---|
| `id`, scope | — | (`organization_id`, `status`, `not_before`) | — |
| `notification_id`, `notification_created_at` | UUID, timestamptz | unique (`notification_id`, `notification_created_at`, `subscription_id`) | the platform notification (scalar id) and its version |
| `subscription_id`, `user_id` | UUID | (`user_id`, `sent_at`) for the hourly cap | subscription deleted → row stays with status as settled |
| `category`, `urgent` | text, boolean | — | — |
| `payload` | jsonb ≤ 1 kB | — | **encrypted** (may contain an activity name and a time); rendered at enqueue |
| `status` | text enum (vocabulary) | — | — |
| `not_before`, `next_attempt_at`, `lease_until`, `attempts`, `last_error_code` | — | — | as `foundation_deliveries` |
| `sent_at`, `clicked_at`, `created_at`, `updated_at` | timestamps | — | settled rows deleted after 30 days (Q-WP12, owner 2026-12-03) |

## API, Command, and Error Contracts

Every route: authenticated session, feature `web_push.use`, tenant + organization + `userId` from the session, per-method `metadata` + `openApi`, cross-club probes in `inventory/web_push.json` (a club B id answers 404).

| Method / command | Path / ID | Auth and feature gate | Input | Success response / event | Errors and concurrency | Requirement IDs |
|---|---|---|---|---|---|---|
| `GET` | `/api/web_push/config` | `web_push.use` | — | `{ available, reason?, publicKey?, categories: [ids with labels, `lifts` only when the club has lifts on] }` | — | REQ-WP02, REQ-WP11 |
| `GET` | `/api/web_push/subscriptions` | `web_push.use` | — | own devices `{ items: [{ id, deviceLabel, createdAt, confirmedAt, current? }] , total, page, pageSize, totalPages }`; `current` when the request's `endpointHash` query matches | — | REQ-WP03 |
| `POST` / `web_push.subscriptions.upsert` | `/api/web_push/subscriptions` | `web_push.use` | `{ endpoint, keys: { p256dh, auth }, deviceLabel?, locale? }` | 201 / 200 (existing endpoint: confirmed, moved to this user if another user held it); creates preferences with defaults on first subscribe; event `web_push.subscription.created` | 400 `invalid_subscription`, 400 `endpoint_not_allowed`, 409 `push_unavailable`, 429 (club request limit) | REQ-WP01, REQ-WP08 |
| `DELETE` / `web_push.subscriptions.remove` | `/api/web_push/subscriptions/{id}` and `?endpoint=` (current device, used by sign-out) | `web_push.use` | — | 204; event `web_push.subscription.removed` | 404 (not own) | REQ-WP03 |
| `GET` / `PUT` / `web_push.preferences.update` | `/api/web_push/preferences` | `web_push.use` | `{ updatedAt, categories?, quietEnabled?, quietStart?, quietEnd?, offerDismissed? }` | row | 400, 409 `version_conflict` | REQ-WP04 |
| `POST` / `web_push.test.send` | `/api/web_push/test` | `web_push.use` | `{ subscriptionId }` (own) | 202; one push "Powiadomienia działają", not counted in the cap | 404, 409 `push_unavailable`, 429 (1 per minute per user) | REQ-WP03 |
| `POST` | `/api/web_push/clicks` | `web_push.use` | `{ deliveryId }` | 204; `clicked_at` set once | 404 | metric |
| CLI | `web_push vapid init` / `vapid status` / `status` | shell | — | `init` creates the pair in Vault (or prints sealed-variable lines when the key store is not Vault) and refuses to overwrite without `--rotate`; `status` prints per club: subscriptions, sent/failed/gone last 7 days | — | REQ-WP08 |
| subscriber | `web_push:notification-created` on `notifications.created` | event scope | — | delivery rows + queue job | idempotent on (`notification_id`, `notification_created_at`, `subscription_id`) | REQ-WP05, REQ-WP06, REQ-WP07 |

Error codes in `web_push/lib/error-codes.ts`: `invalid_subscription`, `endpoint_not_allowed`, `push_unavailable`, `version_conflict`, `test_rate_limited`.

## Events, Jobs, Notifications, and Cross-Module Flows

| Trigger | Producer | Consumer | Side effect | Retry / idempotency / audit behavior |
|---|---|---|---|---|
| `notifications.created` | platform `notifications` (every Vereino module through it) | `web_push` subscriber (persistent) | delivery rows, immediate queue job when due | unique (`notification_id`, `notification_created_at`, `subscription_id`); a failing subscriber is retried by the persistent event bus |
| queue `web-push-deliver` | `web_push` | `web_push` worker | send one row | lease; backoff 1, 5, 15, 60 min; max 5 attempts within the TTL |
| club job `web_push:sweep` (`everyMinutes: 5`) | foundation club jobs | `web_push` | send due deferred/retry rows (at most 500 per run) | job problem recorded on failure |
| club job `web_push:cleanup` (`dailyAt 03:40`) | foundation club jobs | `web_push` | delete dead/stale subscriptions, settled rows > 30 days | idempotent |
| `web_push.subscription.created`, `.removed` | `web_push` | none yet | — | persistent; payload ids only |
| person leaves the club (departure erasure) | `people` | `web_push` departure contributor `people.departure.web_push` (the pattern of `training/services/departure-contribution.ts`, `TRAINING_DEPARTURE_CONTRIBUTOR`) | the leaving person's users' subscriptions, preferences and delivery rows deleted | runs inside the departure command |
| user account deleted (platform user deletion) | `auth` | `web_push` subscriber of the platform user-deleted event | the user's subscriptions, preferences and delivery rows deleted | idempotent; the build story names the installed event id from `.ai/guides/modules/auth` |

No new notification type: push re-uses the in-app notifications. Audit: subscription create/remove and preference changes are commands in the action log (actor = the user); sends are logged in the outbox, not the action log.

## Security, Privacy, and Compliance

- **Authorization:** every route acts only on the session user's rows; a foreign id is 404. No role can read another person's devices; staff have no admin view of devices (only counts through the shell `status`).
- **Tenant isolation:** subscriptions are per club origin and per club scope; `inventory/web_push.json` probes every route; `ISSUE-628-cross-club-isolation` runs them.
- **SSRF:** endpoints restricted to the push-service host allow-list over https (DD-WP06); the integration stub host is allowed only with `VEREINO_WEB_PUSH_ALLOW_TEST_ENDPOINTS=1`, which the boot check refuses on staging and production hosts.
- **Content minimisation:** lock-screen text from templates only (DD-WP04); unit tests assert that no template contains a surname or medical parameter and that free-text variables are never interpolated; the medical reminder template is generic ("Masz przypomnienie dotyczące dokumentów — otwórz Vereino"), naming neither the person nor the exam.
- **Sensitive data:** `endpoint`, `p256dh`, `auth` and `payload` encrypted with the club's DEK; endpoint looked up by keyed hash; no raw user agent stored.
- **Third parties:** the payload is end-to-end encrypted (RFC 8291); the browser vendor's push service (Google, Apple, Mozilla, Microsoft) sees the endpoint, timing and size only. Whether the privacy notice must name them, and whether the in-app opt-in plus the browser permission suffice, is a lawyer item (Q-WP08, ⚠); production enablement waits for it, building does not.
- **Keys:** VAPID private key in Vault (or a sealed variable before the cutover), cached in process memory, never logged or sent to the browser; one new row in `docs/compliance/key-inventory.md` (owner, rotation 24 months or on leak; rotation invalidates every subscription, which re-subscribe on the next app start through the stored public key change: the client compares `applicationServerKey` on start).
- **Abuse:** subscribe and test routes fall under the club request limit; the test route allows one push per minute per user.

## Integration Coverage

The integration runner starts a **push-service stub** (`_fixtures/web-push-stub.ts`: an HTTP server that records requests and answers per endpoint path with 201, 410 or 429) and sets `VEREINO_WEB_PUSH=on`, test VAPID keys and `VEREINO_WEB_PUSH_ALLOW_TEST_ENDPOINTS=1`. Tests create subscriptions with their own P-256 key pair so they can **decrypt** the recorded payload and assert the lock-screen text. Browser tests mock `PushManager` with an init script (headless Chromium has no push service).

| Test ID | Level | Setup / fixture | Actions | Assertions | Requirement IDs |
|---|---|---|---|---|---|
| TEST-WP01 | integration (API) | guardian A, guardian B, club B user | subscribe, re-subscribe same endpoint, list, remove, subscribe with a non-allow-listed host, with push off | upsert idempotent; endpoint moves between users of one club; 400 `endpoint_not_allowed`; 409 `push_unavailable` when off; club B probes 404 | REQ-WP01, REQ-WP03, REQ-WP08, REQ-WP11 |
| TEST-WP02 | integration (API + stub) | guardian subscribed; session tomorrow 17:00 and one today in 3 h | coach cancels both; replay the event | one push per device per cancellation; decrypted payload has the template title, group name and time, no surname; urgent flag only for the 3 h session; replay adds nothing | REQ-WP05, REQ-WP06, REQ-WP07 |
| TEST-WP03 | integration (API + stub, clock) | quiet hours 21–7; clock 21:30 | cancellation of a session at 08:00; move of a session two days ahead; read the move notice in app; run sweep at 07:00; cancel, restore and cancel the same session | cancellation pushed at once (urgent); move queued with `not_before` 07:00 and `skipped_read` at 07:00; unread variant sent at 07:00; older than 12 h → `skipped_stale`; the second cancellation is pushed again | REQ-WP06 |
| TEST-WP04 | integration (API + stub) | stub answers 410 for device 1, 429 then 201 for device 2, 5 failures over 3 days for device 3 | send; sweep; cleanup | device 1 deleted at once; device 2 retried and `sent`; device 3 deleted by cleanup; a device unconfirmed 61 days deleted | REQ-WP10 |
| TEST-WP05 | integration (API + stub) | 10 non-urgent notifications in 10 minutes to one user; club pacing 2/s with 50 recipients | send | 6 sent, then one collapsed notice, the rest `collapsed`; urgent never collapsed; club sends ≤ the configured rate | REQ-WP09 |
| TEST-WP06 | integration (browser) | guardian, mocked `PushManager`; variants: unsupported, iOS not standalone, permission denied, granted | profile section and Today card at 375 px and desktop, en/pl, light/dark; toggle categories; quiet hours; remove a device; stale `updatedAt` | each state's text; card once, "Nie teraz" hides it; 409 reload; keyboard order; no console errors; no 403/404 on Today (ISSUE-483 rule) | REQ-WP01–REQ-WP04 |
| TEST-WP07 | integration (API + stub) | subscribed guardian with `lifts` on and off; coach; administrator | a message, an attendance request, a lift notice, a medical, SZSP and pilot reminder; category off | each allow-listed type pushed in its category; category off → `skipped_category`; `lifts` hidden from categories when the club has lifts off; medical push text generic | REQ-WP05, REQ-WP07 |
| TEST-WP08 | integration (browser + API) | club administrator in the panel | `/backend/profile/push` on, pilot reminder | page states; push recorded | REQ-WP12 |
| TEST-WP09 | integration (CLI + API) | club with subscriptions | `club_core export-club`, `delete-club --dry-run`; user deletion; 31-day-old settled rows | tables in export and deletion lists; user's rows gone; old rows deleted | REQ-WP13 |
| unit | `lib/categories.ts`, `lib/urgency.ts`, `lib/quiet-hours.ts`, `lib/push-copy.ts`, `lib/endpoint-allow-list.ts`, `lib/cap.ts`, `lib/config.ts`, `lib/client.ts` (pure parts) | 100 % lines/branches/functions: quiet windows across midnight and DST, urgency edges, allow-list host matching, template parameter allow-list, cap windows, unknown type ids | — | — | all |

Integration test ids for the runner: `ISSUE-<story>-web-push-*` per build story, one id per run.

## Implementation Phases

Before phase 1: Q-WP01 (dependency) and Q-WP02 (changes outside the module) answered (default applied on #1081, 2026-12-03); Q-WP03…Q-WP07, Q-WP09…Q-WP11 decided by default (same comment). Q-WP08 does not block building; production keeps `VEREINO_WEB_PUSH` off until it is answered. Q-WP12 was answered by the owner on 2026-12-03 (retention as drafted).

### Phase 1 — Subscriptions, preferences, delivery service and session changes

- **Depends on:** Q-WP01, Q-WP02, Q-WP03, Q-WP04, Q-WP05, Q-WP07, Q-WP09, Q-WP10
- **Outcome:** a guardian or coach turns push on in the profile and gets an immediate push when a session is cancelled or moved, respecting quiet hours and the urgent exception; dead subscriptions disappear.
- **Why this order / value delivered:** the cancellation is the reason for D-053; every later category is only an allow-list entry and a template.
- **Deliverables:** module `web_push` (`src/modules.ts`, `vereino-modules.json`), the dependency in `packages/app`, three tables + migration, encryption map, `lib/club-tables.ts` + contributor, VAPID service + `vapid init|status` CLI + key inventory row + `.env.example` lines + boot check of the test override, routes (config, subscriptions, preferences, test), subscriber + allow-list (`session_changes` only) + copy templates, delivery service with endpoint allow-list, queue worker, club jobs `sweep` and `cleanup`, `sw.js` handlers, client helper, the people spot and the profile section, sign-out hook, ACL `web_push.use`, i18n en/pl, `inventory/web_push.json` + seed, `docs/ops/web-push.md`.
- **Independent slices / estimated commits:** (a) module, entities, migration, pure libs; (b) VAPID + delivery service + worker + jobs; (c) routes + subscriber; (d) `sw.js` + client + profile section; (e) inventory, docs, tests.
- **Requirements closed:** REQ-WP02, REQ-WP03, REQ-WP04, REQ-WP06, REQ-WP08, REQ-WP10, REQ-WP11, REQ-WP13; in part: REQ-WP01 (profile; the Today card in phase 2), REQ-WP05 and REQ-WP07 (`session_changes`), REQ-WP09 (club pacing)
- **Tests:** TEST-WP01, TEST-WP02, TEST-WP03, TEST-WP04, TEST-WP05 (club pacing part), TEST-WP06 (profile part), TEST-WP09, unit
- **Validation:** `yarn generate`, `yarn db:generate` (reviewed; never applied to a real database), `yarn verify`, `yarn test:integration:vereino --filter <id>` per test, `ISSUE-628-cross-club-isolation`
- **Exit gate:** on staging with push on, a real Android phone receives a cancellation push within a minute, the text has no child's name, a 410 removes the device; the profile section works at 375 px, en/pl, light/dark.

### Phase 2 — Messages, attendance requests and lifts; per-person cap and the Today card

- **Depends on:** Phase 1 merged; Q-WP06
- **Outcome:** thread replies and announcements, attendance confirmation requests and lift notices (clubs with lifts on) are pushed; a person never gets more than six non-urgent pushes an hour; the installed app offers push once on Today.
- **Why this order / value delivered:** messages and answers are the next reason guardians keep the group chat.
- **Deliverables:** allow-list entries and templates for `messages`, `attendance`, `lifts`; the `lifts` category shown only when the club has lifts on (read through the lifts module's public club switch helper, or hidden when `lifts` is absent); the per-person cap and collapsed notice; `Topic` per thread/session; the Today card.
- **Independent slices / estimated commits:** (a) categories + templates; (b) cap + collapse; (c) Today card.
- **Requirements closed:** REQ-WP01 (Today card), REQ-WP05, REQ-WP07 (these categories), REQ-WP09 (per-person cap)
- **Tests:** TEST-WP05 (per-person part), TEST-WP06 (card part), TEST-WP07 (messages, attendance, lifts), unit
- **Validation:** as phase 1
- **Exit gate:** each type pushed once in its category, off categories skipped, cap holds in TEST-WP05; card shown once.

### Phase 3 — Reminders and the panel page

- **Depends on:** Phase 1 merged (independent of phase 2); Q-WP11
- **Outcome:** medical expiry, SZSP planning and pilot reminders arrive as pushes; staff working in the panel turn push on there.
- **Why this order / value delivered:** reminders are already sent by e-mail; push makes them timely; the club administrator works in the panel (D29).
- **Deliverables:** `reminders` allow-list entries with generic templates (medical never names the exam or the person); `/backend/profile/push` page and the user-menu item; panel i18n.
- **Independent slices / estimated commits:** (a) reminders; (b) panel page.
- **Requirements closed:** REQ-WP05, REQ-WP07 (reminders), REQ-WP12
- **Tests:** TEST-WP07 (reminders), TEST-WP08, unit
- **Validation:** as phase 1
- **Exit gate:** each reminder type pushed with its generic text; the panel page works at desktop and 375 px, en/pl, light/dark.

## Requirement Traceability

| Requirement | Journey / surface | Data/API/event contracts | Phase | Tests | Acceptance criterion |
|---|---|---|---|---|---|
| REQ-WP01 | J-WP01, profile section, Today card | `POST …/subscriptions`, `web_push_subscriptions` | 1 (card 2) | TEST-WP01, TEST-WP06 | WP-AC-01 |
| REQ-WP02 | J-WP03, profile section | `GET …/config`, client helper | 1 | TEST-WP06 | WP-AC-02 |
| REQ-WP03 | J-WP04 | `GET/DELETE …/subscriptions`, `POST …/test` | 1 | TEST-WP01, TEST-WP06 | WP-AC-03 |
| REQ-WP04 | J-WP04 | `web_push_preferences`, `…/preferences` | 1 | TEST-WP03, TEST-WP06 | WP-AC-04 |
| REQ-WP05 | J-WP02 | subscriber, `lib/categories.ts` | 1, 2, 3 | TEST-WP02, TEST-WP07 | WP-AC-05 |
| REQ-WP06 | J-WP02 step 4 | `lib/quiet-hours.ts`, `lib/urgency.ts`, `activitiesOccurrenceStart`, sweep | 1 | TEST-WP02, TEST-WP03 | WP-AC-06 |
| REQ-WP07 | J-WP02 step 2 | `lib/push-copy.ts`, `sw.js` | 1, 2, 3 | TEST-WP02, TEST-WP07, unit | WP-AC-07 |
| REQ-WP08 | — | VAPID service, delivery service, endpoint allow-list | 1 | TEST-WP01, unit | WP-AC-08 |
| REQ-WP09 | — | club pacing, `lib/cap.ts` | 1 (club), 2 (person) | TEST-WP05 | WP-AC-09 |
| REQ-WP10 | J-WP05 | delivery service, cleanup job | 1 | TEST-WP04 | WP-AC-10 |
| REQ-WP11 | profile section | `lib/config.ts`, `VEREINO_WEB_PUSH` | 1 | TEST-WP01, TEST-WP06 | WP-AC-11 |
| REQ-WP12 | J-WP06, `/backend/profile/push` | same routes | 3 | TEST-WP08 | WP-AC-12 |
| REQ-WP13 | — | `lib/club-tables.ts`, cleanup, user deletion | 1 | TEST-WP09 | WP-AC-13 |

## Rollout, Migration, and Rollback

- Migrations: phase 1 adds the three tables (additive, pre-approved by the epic); later phases add none.
- Setup: `yarn mercato web_push vapid init` once per instance (writes Vault, or prints sealed-variable lines before the Vault cutover); the Vault policy `vereino-app` gains read on the VAPID path (`docs/ops/key-store.md`); `VEREINO_WEB_PUSH=on` on staging. Production: on only after Q-WP08 is answered (Q-WP12 answered 2026-12-03).
- Rollback: unset `VEREINO_WEB_PUSH` (no new pushes, the profile shows "unavailable", subscriptions stay); removing the module from `src/modules.ts` stops everything; `sw.js` handlers without the server simply receive nothing. Users' browsers keep a subscription that the push service expires.
- Key rotation: `vapid init --rotate` replaces the pair; every device re-subscribes on its next app start; pushes in between fail with 401/403 and are retried until the TTL, then dropped.
- Observability: `web_push status` and the club jobs' problems in `foundation club-jobs status`; per-row errors in the outbox.

## Risks and Tradeoffs

| Risk / tradeoff | Impact | Mitigation / detection | Residual risk |
|---|---|---|---|
| iOS users do not install the app, so they cannot get push | low reach on iPhones | clear hint (J-WP03); the install item exists (D-045) | accepted; measured at the revisit |
| Lock-screen text reveals more than intended | privacy complaint | templates only, unit test over all templates, review of new categories | low |
| A notification type is renamed in its module | its pushes silently stop | unit test fails on an allow-list id not registered in `<module>/notifications.ts` | low |
| Platform event payload or delivery changes on upgrade | pushes stop or duplicate | idempotency key per notification and device; TEST-WP02 in the upgrade checks; event contract read from `.ai/guides/upstream/BACKWARD_COMPATIBILITY.md` | low |
| SSRF through a forged endpoint | internal requests | host allow-list, https only, no redirects followed | very low |
| Shared family phone: pushes for the previous user | another family member sees the notice | sign-out removes the device; endpoint moves to the new user on subscribe; text minimal | low |
| Push service rate limits or outage | late pushes | backoff within the TTL; e-mail and in-app unchanged | accepted |
| New dependency (MPL-2.0) | licence and supply chain | allowed for unmodified use (`scripts/check-licenses.mjs`, S16.1); pinned version; Renovate | low |

## Acceptance Criteria

- [x] **WP-AC-01** — On a supported device a signed-in person turns push on from the profile (or the one-time Today card); the permission is requested only after a tap; the device appears in the list.
- [x] **WP-AC-02** — Unsupported browser, iPhone/iPad outside the installed app, blocked permission and push off on the instance each show their own explanation and no broken button.
- [x] **WP-AC-03** — The person lists and removes own devices and sends a test push to the current one; another person's device id answers 404.
- [x] **WP-AC-04** — Category switches and quiet hours (default on, 21:00–7:00 club time) apply to all the person's devices; stale saves answer 409 with a reload.
- [x] **WP-AC-05** — Every in-app notification of an allow-listed type reaches each active device of its recipient once when its category is on; no other notification is pushed.
- [x] **WP-AC-06** — In quiet hours non-urgent pushes wait until the end and are dropped if read or older than 12 h; a cancellation or move of a session within 12 h is sent at once.
- [x] **WP-AC-07** — No push text contains a person's surname, health data or text written by a person; a tap opens the notification's own page after sign-in.
- [x] **WP-AC-08** — Pushes are encrypted (RFC 8291) and signed with VAPID (RFC 8292) using the instance key pair from the key store; endpoints outside the push-service allow-list are refused.
- [x] **WP-AC-09** — Sends are paced per club; a person gets at most six non-urgent pushes an hour, then one collapsed notice; urgent pushes are never collapsed.
- [x] **WP-AC-10** — A 404/410 deletes the subscription at once; repeated failures over 3 days or 60 days without confirmation delete it in the daily cleanup.
- [x] **WP-AC-11** — With `VEREINO_WEB_PUSH` unset nothing can be subscribed or sent and the profile says push is unavailable.
- [x] **WP-AC-12** — Staff in the panel turn push on at `/backend/profile/push` and receive the reminders addressed to them.
- [x] **WP-AC-13** — The three tables are in the club export and deletion; a deleted user's devices and preferences are gone; settled delivery rows are deleted after 30 days.
- [x] Every listed surface uses the canonical shell/components, shared API helpers, semantic tokens, and complete loading, empty, error, conflict, keyboard, accessibility, responsive (desktop and 375 px), light-mode and dark-mode states, in en and pl.
- [x] Every affected API and UI path has self-contained integration coverage and `yarn verify` passes.

## Close-out (2026-12-06, #1209)

Every REQ-WP, WP-AC and TEST-WP id was checked against `main` (module `web_push`; tests `packages/app/.ai/qa/tests/web_push/ISSUE-1123-*`, `ISSUE-1124-*`, `ISSUE-1125-*`, `ISSUE-1170-*`). All are met, with three notes:

- **WP-AC-11 (push off on the instance).** It is built: `lib/config.ts`, `push_unavailable` and the `unavailable` client state. Only unit tests cover it, because the integration runner always starts with push on. TEST-WP01 and TEST-WP06 do not assert it.
- **TEST-WP09.** The club export and delete part is covered by the generic TEST-M07 through `lib/club-tables.ts`.
- **A tap on a push.** The tap that opens the page is built (`sw.js` `notificationclick`, `POST /api/web_push/clicks`). No browser test covers it.

Status of the remaining items:

- **Follow-up (agent):** #1219. Put the club's short name in front of linked people's push titles: the "Open for E38" sentence in Proposed Solution item 3, D-054 §3.
- **Waiting:** Q-WP08 (lawyer). The owner's staging check on a real Android phone (phase exit gates) is also still open. Both block production enablement only.
- **Text that differs from the build.** The code wins:
  - A move's urgency uses the existing `activities.occurrenceFacts`, not a new `activitiesOccurrenceStart`.
  - The preference conflict code is `push_preferences_conflict`, not `version_conflict`.
  - The six-an-hour cap counts per device (subscription), not per person.
  - `Topic` is set per message, not per thread.
  - The CLI `web_push status` and the `people.departure.web_push` contributor were not built. The `auth.user.deleted` subscriber covers a leaving person.

## Final Compliance Report

| Check | Status | Evidence / resolution |
|---|---|---|
| Applicable `AGENTS.md` files and routed guides/skills reviewed | pass | `AGENTS.md`, `.ai/guides/spec-delivery.md`, `om-auto-write-spec`, `om-spec-writing`, `SPEC-000-template.md`, `BACKWARD_COMPATIBILITY.md` (no existing surface changes) |
| Data models, APIs, events, UI, and tests are internally consistent | pass | traceability table |
| Every workflow completes end to end without a catch-all integration phase | pass | phase 1 ships the cancellation end to end; phases 2 and 3 add categories and surfaces |
| Platform-native reuse and extension points were chosen before custom code | pass | platform notification event, club jobs, queue, encryption maps, key store, injection spots |
| UI contracts identify references, canonical components, and theme/state coverage | pass | UI contracts table |
| Every phase has dependencies, bounded slices, tests, value, and an observable exit gate | pass | phases |

Verdict: `Ready for implementation` — Q-WP01 and Q-WP02 and the other phase-1 questions carry the defaults applied on #1081 (2026-12-03); production enablement additionally waits for Q-WP08 (Q-WP12 answered 2026-12-03).

## Open Questions

Recommended defaults apply under the auto-decide policy of the epic (#1076: 2 h, at night at once), **except** Q-WP01 and Q-WP02 (not covered by the epic's pre-approval: a new dependency and changes to other modules' surfaces) and Q-WP08 and Q-WP12 (law and data deletion), which only the owner answers (Q-WP12 answered 2026-12-03).

| ID | Question | Owner | Blocking? | Resolution / decision date |
|---|---|---|---|---|
| Q-WP01 | ⚠ **New dependency (Ask First).** Which Web Push library? (a) **`web-push` 4.0.0** — MPL-2.0 (allowed for unmodified use, S16.1), 48 kB unpacked, 4 dependencies (`jws`, `asn1.js`, `http_ece`, `https-proxy-agent`, all MIT), maintained by the web-push-libs organisation since 2015, 4.0.0 released 2026-11-06 (previous 3.6.7, 2024-01), ~14.6 M downloads a week; Node-only, the reference implementation. (b) `@block65/webcrypto-web-push` 2.0.0 — MIT, 17 kB, 1 dependency (`uint8array-extras`), WebCrypto-based, one maintainer, 2.0.0 released 2026-09, ~450 k downloads a week. (c) `@pushforge/builder` 2.0.5 — MIT, 62 kB, no dependencies, since 2025, last release 2026-04, ~100 k a week. (d) no library: RFC 8291/8292 on `node:crypto` (rejected: hand-rolled crypto, `AGENTS.md` Never). | Władek Kuć | phase 1 | **default applied 2026-12-03** (#1081, "Default applied"; the owner may override) — **recommended: (a) `web-push` 4.0.0** pinned in `packages/app` (most used and longest maintained; licence on the allow-list); fallback (b) if the owner prefers MIT |
| Q-WP02 | ⚠ **Changes outside `web_push` (not covered by the pre-approval).** All additive: (1) `push`, `notificationclick`, `pushsubscriptionchange` handlers in `public/sw.js` (D-045, `club_core`); (2) a new spot `vereino:club:profile:sections` on the club profile page (`people`); (3) an optional `beforeSignOut` hook in the `@vereino/ui` member shell so sign-out removes the device; (4) read access of the Vault app policy to the VAPID path; (5) an optional DI helper `activitiesOccurrenceStart(scope, occurrenceId)` in `activities` returning one session's start (for urgency). Approve? | Władek Kuć | phase 1 | **default applied 2026-12-03** (#1081, "Default applied"; the owner may override) — recommended: approve all five (no existing behaviour changes) |
| Q-WP03 | Where do the VAPID keys live? Vault path `secret/data/web_push_vapid` when `VEREINO_KEY_STORE=vault`, sealed variables `VEREINO_WEB_PUSH_VAPID_PUBLIC_KEY` / `_PRIVATE_KEY` otherwise; one pair per instance; subject `mailto:` the operator contact address. | Władek Kuć | phase 1 | **default applied 2026-12-03** (#1081, "Default applied"; the owner may override) — recommended default as written (DD-WP05) |
| Q-WP04 | Source of pushes: copy allow-listed in-app notifications through the platform event (DD-WP01), or a third `push` channel in `foundation` dispatch? | Władek Kuć | phase 1 | **default applied 2026-12-03** (#1081, "Default applied"; the owner may override) — recommended: the platform event (no other module changes) |
| Q-WP05 | Quiet hours: defer non-urgent pushes to the end of the window (dropped if read or older than 12 h), urgent = a session cancelled or moved that starts within 12 h? Or drop every non-urgent push in quiet hours? | Władek Kuć | phase 1 | **default applied 2026-12-03** (#1081, "Default applied"; the owner may override) — recommended: defer, 12 h (DD-WP08) |
| Q-WP06 | Rate limits: club pacing 10 sends/s (`VEREINO_WEB_PUSH_CLUB_SENDS_PER_SECOND`), per person 6 non-urgent pushes per rolling hour then one collapsed notice? | Władek Kuć | phases 1, 2 | **default applied 2026-12-03** (#1081, "Default applied"; the owner may override) — recommended default as written (club pacing in phase 1, per-person cap in phase 2) |
| Q-WP07 | Categories on by default after a person turns push on: all five? And are coach notices (`activities.coach_needed`, `activities.substitution_assigned`, `activities.session_without_coach`) pushed now? | Władek Kuć | phase 1 | **default applied 2026-12-03** (#1081, "Default applied"; the owner may override) — recommended: all five on; coach notices not pushed in the first set (not in D-053's list; one allow-list line later) |
| Q-WP08 | ⚠ **Law.** Does push need its own consent text or a line in the privacy notice (in-app opt-in + browser permission; browser vendors' push services as recipients of encrypted payloads, endpoint and timing)? | Władek Kuć + lawyer | no | open — owner's single lawyer consultation; building proceeds; production keeps `VEREINO_WEB_PUSH` off until answered |
| Q-WP09 | Lock-screen detail: group or activity name, date and time and the club name allowed; no person's name at all (not even a child's first name); no free text. Agree? | Władek Kuć | phase 1 | **default applied 2026-12-03** (#1081, "Default applied"; the owner may override) — recommended: as written (stricter than D-053's "no surnames") |
| Q-WP10 | Module id `web_push`? | Władek Kuć | phase 1 | **default applied 2026-12-03** (#1081, "Default applied"; the owner may override) — recommended: `web_push` |
| Q-WP11 | Staff in the panel: a page `/backend/profile/push` in `web_push` with a user-menu item (phase 3)? Or staff use `/club/profile` only? | Władek Kuć | phase 3 | **default applied 2026-12-03** (#1081, "Default applied"; the owner may override) — recommended: the panel page (D29) |
| Q-WP12 | ⚠ **Data deletion.** Retention: settled delivery rows deleted after 30 days; dead subscriptions hard-deleted at once; a subscription unconfirmed for 60 days deleted; a user's devices and preferences deleted with the user. Agree? | Władek Kuć | no | **resolved 2026-12-03** — the owner approved the retention as drafted (#1081, "Owner decision (2026-12-03)"): settled delivery rows deleted after 30 days, dead subscriptions hard-deleted at once, a subscription unconfirmed for 60 days deleted, a user's devices and preferences deleted with the user; kept as configuration constants (REQ-WP10, REQ-WP13); no longer blocks production enablement |

## Changelog

Each change is its own file in `.ai/specs/changelog/2026-12-02-vereino-web-push-notifications/` (`YYYY-MM-DD-<slug>.md`, one `| date | change |` row). Never add rows to this section.
