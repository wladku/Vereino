# Personal calendar subscription feed: the club's sessions in the phone's own calendar

**Date**: 2026-12-19
**Status**: In progress — owner decision 2026-12-20 on PR #1804 (story #1772, epic #1771): the Ask First items Q-CF10, Q-CF11 and Q-CF12 approved; Q-CF01…Q-CF09 and Q-CF13 resolved with the recommended defaults; L-CF1…L-CF3 stay with the lawyer and gate only the production switch. Both phases are built: phase 1 (PR #1829) and phase 2 (PR #1855) are merged. Open: only the manual staging check TEST-CF08 (AC-CF01, the owner's iOS and Google Calendar subscription; the two generic criteria close with that exit gate) and the lawyer items L-CF1…L-CF3, which gate the production switch (close-out round 3, #2046).

> Epic E56 (#1771), story E56-S01 (#1772); gap analysis `.ai/analysis/2026-12-19-gap-analysis.md` section P6. Answers
> Q-048 of the club spec (`.ai/specs/implemented/2026-10-20-vereino-club-management.md`): the feed is its own specification, separate
> from the member agent channel (DD-40), and whether it ships for the first club is Q-CF01 below. The owner answered the
> Open Questions and approved the Ask First items (Q-CF10…Q-CF12) on PR #1804 on 2026-12-20. The example club
> is the fictional KS Victoria.

## TLDR

A guardian, an adult member or a coach of KS Victoria turns on "Calendar on your phone" in `/club/profile`, taps one
button, and the phone's own calendar (Google, Apple or Outlook) subscribes to a private address. From then on the
calendar shows their own sessions, their wards' sessions or the sessions of the groups they coach, with times, moves and
cancellations, without opening Vereino.

The address carries a long random token. The feed holds no other person's name and no contact data, and by default no
place and no child's name. The member sees when their calendar last fetched the feed and can revoke or reissue the
link at any time.

The feed reuses:

- the role calendars of `activities` (`services/calendar.ts`);
- the foundation token link (P-10);
- the sessionless rate limiter;
- the profile spot `vereino:club:profile:sections`.

The smallest coherent outcome is phase 1: a guardian's or member's feed of their own and their wards' sessions. The
coach's groups follow in phase 2.

## Problem Statement

- **Today:** the schedule lives only in Vereino: `/club/calendar` (`GET /api/activities/calendar` with `as=self`,
  `guardian` or `coach`), the Today tiles, and the cancellation notice (`activities.occurrence_cancelled`: in-app,
  e-mail, and web push since E38).
  - There is no calendar feed: no `text/calendar` or `.ics` anywhere in `packages/app/src` (re-checked on `main`
    `7bf8f5308`, 2026-12-20).
  - The club spec deferred the feed twice: its research test TEST-C18 "iCal" was "deferred — Q-048", and phase 2
    step 4 listed "the calendar subscription feed (Q-048)" as deferred.
- **Pain:** a parent of two children in two KS Victoria groups keeps the family's week in the phone's calendar. To plan
  around training they open Vereino, read two calendars and copy the times by hand, or they skip that and ask in the
  group chat. A coach who also has a job plans the week in a work calendar and keeps the club's sessions in their head.
- **Evidence:**
  - The brief's riskiest assumption A07 ("in-app notifications and e-mail reach guardians") has a recorded guardian who
    mutes messengers and checks the schedule the day before. The phone's calendar is where such a person already looks.
  - The gap analysis ranks this P6 (size L, spec first).
  - Every member-facing competitor studied (below) offers a calendar subscription.
- **Why existing behavior is insufficient:** the in-app calendar needs a sign-in and a visit to the app or browser, and
  the notices reach only people who read them. Neither puts the session into the calendar that holds the family's other
  plans, and neither shows conflicts with them.

## Overview and Success Measures

- **Primary outcome:** at a pilot club, at least 20 % of guardians with an account turn the feed on within eight weeks
  of release, and at least 80 % of the feeds turned on are still being fetched four weeks later (a read in the last 7
  days).
- **Leading indicators:**
  - the number of live feeds per club and their last-read dates (counted per club, never per person);
  - the share of feeds revoked or reissued within a day of creation (a high share means the subscribe step confused
    people);
  - support questions about "the calendar does not update".
- **Baseline:** 0 feeds. Use of the in-app calendar is not measured per person.
- **Market / product reference:**
  - *Spond, TeamSnap, SportsEngine, Heja* each offer a per-user "subscribe to calendar" (ICS) address.
    - Adopted: one private address per user, holding all of the user's own and children's events, with cancelled
      events kept and marked.
    - Rejected: TeamSnap's per-team public feeds (anyone with the team's link sees the team; Vereino keeps every address
      personal).
    - Rejected: Spond's inclusion of the other participants and the organiser's phone number in the description (the
      brief's minimum-data rule).
  - *Google Calendar, Apple Calendar, Outlook* as clients: a subscription is read-only and is refreshed on the client's
    own schedule. Google refreshes every few hours, up to a day, and this cannot be configured. Apple and Outlook
    honour `REFRESH-INTERVAL` / `X-PUBLISHED-TTL` within their own limits.
    - Adopted: the feed is a convenience, never the channel for a last-minute cancellation. The notices stay that
      channel, and the page says so.
  - *Nextcloud, Open-Xchange* (open source): the subscription address carries a long random token, revocable by its
    owner, and no other credential.
    - Adopted, through Vereino's existing token link (P-10).

## Goals

- **REQ-CF01** — A guardian or an adult member with an account turns on a personal calendar feed in `/club/profile` and
  subscribes their phone's calendar to it in at most three taps from the profile.
- **REQ-CF02** — The feed lists the sessions of the groups that the member (`self`) and each of their wards
  (`guardian`) are participants of on each session date, in a fixed window (Q-CF05).
  - The list is computed from the member's current grants on every read. A ward who leaves a group, or a guardianship
    that ends, leaves the feed on the next read.
- **REQ-CF03** — A coach's feed can also list the sessions of the groups they coach and the sessions they substitute in
  (the `as=coach` perspective), for as long as they hold `activities.coach`.
- **REQ-CF04** — Each event shows the start and end, the group and the kind of session.
  - A cancelled session stays in the feed, marked as cancelled.
  - A moved session keeps its identity and shows the new time.
  - A deleted session disappears.
- **REQ-CF05** — By default (the minimum content), an event holds no person's name, no contact data, no place, no
  declaration and no free text written by staff. The member may turn on the place and their wards' first names for
  their own feed (Q-CF03, Q-CF04).
- **REQ-CF06** — The member sees whether the feed is on, its options, and when their calendar last fetched it.
  - They can revoke it: the address stops working at once.
  - They can reissue it: a new address, and the old one stops working.
- **REQ-CF07** — The feed address is the only credential.
  - It is unguessable and stored only as a hash.
  - Vereino never logs it.
  - It is rate-limited per address and per client.
  - It answers the same 404 for an unknown, malformed, revoked, expired or foreign token.
  - Many-clubs isolation (D-034) holds: a feed never lists another club's session.
- **REQ-CF08** — The feed answers 404 as soon as its holder loses access: the account is deleted or blocked, or no longer
  holds `people.self`; the club is restricted (club access state) or deleted; or the feature is switched off on the
  instance.
  - The rows of a person who is anonymised, or whose account is deleted, are deleted.
  - A member who merely has no current group (for example after leaving every group) gets a valid empty calendar.
- **REQ-CF09** — A feed ends with its holder's password (owner decision on #1954, 2026-12-25; security report since
  2026-12-06, A07). When the holder changes their password, has one set for them by staff, resets it through the
  e-mail link, or has their own new password copied into a linked club account (account links), every live feed of
  that user in that club is revoked in the same step, as their sessions are ended: each old address answers 404, and the
  person turns the feed on again and adds the new address to the calendar.
  - Only that user's feeds end: another guardian's feed of the same child is not touched.
  - An ordinary sign-out (one session) keeps the feeds.
  - The feed section and the member's password screen say so beforehand.
  - Vereino has no "sign out everywhere" action today; when one is built, it revokes the user's feeds the same way.

## Non-goals

- Writing through the calendar (declaring presence or absence from an event, RSVP). Declarations stay in Vereino
  (REQ-007); a calendar's "accept" or "decline" never reaches the club.
- Section-wide feeds for the coordinator and the club administrator (`as=coordinator`). The administrator works at a
  desktop with `/backend/activities/occurrences`, and a section-wide feed of every group is a larger exposure for little
  gain. Deferred.
- One combined feed across several clubs (the guardian account across clubs, `account_links`). This spec has one feed
  per club; a combined feed is a later question for `account_links` (Q-CF09).
- Separate feeds per ward (one colour per child). One feed per member per club; see Q-CF06.
- Public club feeds (a club's or a group's public schedule as ICS). The public club pages exist; a public feed is a
  separate decision.
- Club events (`activities_club_events`) other than through their part sessions, which are ordinary sessions and appear
  in the feed. Open events, facility rentals, duties and lifts are not in the feed.
- Pushing changes into the calendar (CalDAV, writes through the Google Calendar API). Subscription only.
- The member agent channel (DD-40). It stays its own future specification; this feed is no longer its first slice.

## Proposed Solution

One new token-link table in `activities`, `activities_calendar_feeds`, holds at most one live feed per user and club.
It stores the hash of the token, the user, the chosen perspectives and two content options.

A member creates, changes, reissues and revokes the feed through four commands behind `/api/activities/calendar-feed`
(session required, `people.self`). The UI is a widget that `activities` adds to `people`'s profile spot
`vereino:club:profile:sections`, with a link to it from `/club/calendar`.

The calendar app fetches `GET /api/activities/calendar-feeds/{token}` on the club's own address, without a session.
The route:

1. checks the instance switch;
2. applies the per-token limit;
3. resolves the club from the host (the D-024 slug lookup);
4. runs the one index-backed lookup of the token hash (P-10 `inspect`, which writes nothing);
5. narrows every further query to the found club;
6. checks that the holder's account is still active;
7. rebuilds the holder's grants through `people.scopeService` (`grantsForUser`);
8. renders the sessions the existing role calendars would show that user, through the same internal functions as
   `GET /api/activities/calendar`, as an iCalendar (RFC 5545) document with the minimum content.

Nothing about a session is copied into the feed table. Every read is computed from the live records, so a
cancellation, a move or a lost guardianship shows on the calendar's next fetch.

This closes the stated problems with the least new surface: one table, one sessionless read, one member route family
and one profile widget. It needs no new module, queue, notification or club job; the purge joins the existing
`activities:purge-declaration-links` job.

### Design Decisions and Alternatives

| Decision | Rationale | Alternative considered | Why rejected / deferred |
|---|---|---|---|
| **DD-CF01** One feed per user and club, with the perspectives chosen in it (own, wards, coached groups) | One subscription per phone covers the whole family; one address to keep safe and to revoke | One feed per perspective or per ward | More addresses to leak and to manage; a per-ward feed is Q-CF06 |
| **DD-CF02** The feed's subject is the **user**. Each read checks the account (exists, not deleted, not blocked, holds `people.self`), then recomputes the grants (`ScopeProvider.grantsForUser`, plus `rbacService.userHasAllFeatures` for `activities.coach`) | Same authorization as the member's own `/club/calendar`; a lost grant, feature or account applies at once; nothing about wards is stored with the token | Store the person and target groups at creation (as declaration links store targets) | Stale targets would keep showing a ward after a custody change until the feed was revoked |
| **DD-CF03** Reuse P-10: `createTokenLinkService(CalendarFeed, { use: 'until_expiry', ttlMs, dedicatedTable: true })`. The feed reads with `inspect` and maps every state other than `active` (and an unknown token) to the same 404 | One hashing scheme, the constant-time compare, the DD-35 lookup and `purgeDead` already exist and are tested; `inspect` writes nothing; `peek` would answer 410 `token_link_expired` and reveal that a token once existed | A new token primitive without expiry | Duplicates P-10; an unbounded token conflicts with the S9.5 retention of dead links |
| **DD-CF04** The feed expires after the P-10 time to live (Q-CF07: 365 days). During its last 14 days it carries one all-day event: "Your calendar link ends on {date} — renew it in your profile" | A forgotten address stops working by itself, and the reminder reaches the member where they look, with no notification to build | No expiry; a sliding expiry renewed by reads | No expiry keeps a leaked address alive forever; a sliding expiry needs a write on every read, and never ends for an address that leaked to a server that keeps polling |
| **DD-CF05** Minimum content by default: the title, times in UTC and the status. No place, names, contacts, declarations, notes or staff free text | A link that anyone holding it can read exposes a child's training times; every extra field widens that exposure (lawyer item L-CF1) | Mirror the session page (place, coach, other children under `consented`) | Contact data and other people's names are excluded by REQ-CF05; the place and the ward's first name are options (Q-CF03, Q-CF04) |
| **DD-CF06** Cancelled sessions stay in the feed with `STATUS:CANCELLED` and a localized "Cancelled: " prefix in the title | Google hides some `CANCELLED` events in subscriptions, while Apple and Outlook show them; the prefix makes the cancellation visible everywhere, instead of an event silently vanishing | Drop cancelled sessions from the feed | A vanished event reads as "maybe I deleted it"; a marked one tells the family there is no training |
| **DD-CF07** The feed route answers only on the club's own address, and the token must belong to that club. Any other host (the instance's base address, an unknown host) answers 404 | A token is useless on another club's address; this matches `account_links` handoffs | Accept any token on any address | Wider than needed; the host check costs only the existing D-024 lookup |
| **DD-CF08** An instance switch `VEREINO_CALENDAR_FEEDS` (off by default; on for staging), and no club setting | No migration for a club column; production stays off until the lawyer item is answered (as with `VEREINO_WEB_PUSH`); a club setting can follow if clubs ask (Q-CF08) | A club setting `calendar_feeds_enabled` | An extra migration and admin UI before any club asked |
| **DD-CF09** The table and the commands live in `activities` | `activities` owns sessions, the role calendars and the declaration links; no cross-module ORM relation is needed | A new `calendar_feeds` module; `people` | A module for one table and one route; `people` would have to call into `activities` on every read |
| **DD-CF10** Times in UTC (`DTSTART:…Z`) and no `VTIMEZONE`. One event per session, with `UID:{occurrenceId}@vereino` (a fixed domain, so a change of the club's address keeps every UID). `DTSTAMP` and `LAST-MODIFIED` come from the session's `updated_at`. No `SEQUENCE` | Every client renders UTC in the phone's zone; a stable `UID` makes a moved session an update; `SEQUENCE` belongs to scheduling messages, not subscriptions | A `VTIMEZONE` of the club zone; the club host in the `UID` | More text to get wrong for no visible gain; UIDs would change with the club's address |
| **DD-CF11** No `ETag`/304. The response follows S8.6 for token pages (`private, no-store`, `noindex`) | One rule for every sessionless token route; a body hash would still run every query, so it saves bandwidth only | `ETag` on a hash of the body | Complexity for little gain; revisit if TEST-CF08 or staging load shows a need |

## Domain Vocabulary and Business Rules

| Term / invariant | Precise meaning or rule | Source of truth | Failure behavior |
|---|---|---|---|
| Calendar feed | One row of `activities_calendar_feeds` with `deleted_at` null and `expires_at` in the future; at most one per (tenant, organization, user) | `activities` | A second create answers 409 `calendar_feed_exists`; the UI offers reissue |
| Feed address | `{club base URL}/api/activities/calendar-feeds/{token}`. The base URL comes from the club's own address (`clubOfScope(...).baseUrl`, as `people/commands/accounts.ts` builds links). The token is P-10's 64 hex characters (32 random bytes), shown once at creation or reissue and never stored in clear | P-10, `club_core` | A lost address → reissue; nobody, staff included, can read it back |
| Perspectives | A non-empty subset of `self`, `wards` and (from phase 2) `coach`, chosen at creation and changeable. On each read, a perspective the user no longer holds yields nothing (no error) | the row's `perspectives` | Empty, unknown, or `coach` before phase 2 → 422 `calendar_feed_perspectives_invalid` |
| Feed window | Club-zone dates from 14 days before today to 62 days after today: 77 days, today included (Q-CF05). The feed calls the calendar functions directly and does not pass through `isServedCalendarRange` (the 62-day limit of the page's API) | constant in `activities/lib/calendar-feed.ts` | — |
| Active holder | The platform user of the row exists, is not deleted, is not blocked (`people.persons.update_account`), and holds `people.self` in the club (`rbacService.userHasAllFeatures`) | `auth`, `people` | Not active → 404, the same body as an unknown token |
| Feed ends with the password | A password change, a staff-set password, a reset or a linked club's copy of the user's own new password revokes that user's live feeds in the club (REQ-CF09) | `activities` subscribers | The old address answers 404; the member turns the feed on again |
| Holder's grants | `grantsForUser({ userId, tenantId, organizationId })` of the found club, on today's club date. The `coach` perspective also needs `activities.coach` | `people.scopeService`, `rbacService` | An active holder with no grants → a valid empty calendar (200), so the client keeps the subscription and fills it when access returns |
| Event title | `{group name} · {activity name, or the localized activity type when the activity has no name}`; for a part of a club event, the club event's name. With `show_first_names`, it ends with the concerned wards' first names: `U10 · Training (Ola, Kuba)`. Never an opponent, coach or other person | `activities/lib/calendar-feed.ts` | — |
| Event status | `cancelled` → `STATUS:CANCELLED` and the "Cancelled: " prefix; `planned` and `done` → `STATUS:CONFIRMED`; a session marked `needsReschedule` → `STATUS:TENTATIVE`. Detached sessions are ordinary sessions | same | — |
| Event description | The session page link `{club base URL}/club/occurrences/{id}` and one fixed line, "Details in Vereino" | same | — |
| Last read | `last_read_on`, the club-zone date of the latest successful read. A `nativeUpdate` writes it at most once a day and leaves `updated_at` alone, so it never causes a 409 on `PUT` | the row | A failed write never fails the read |
| Dead feed | Revoked (`deleted_at` set) or expired. Purged by `activities:purge-declaration-links` after P-10's dead-link cutoff | P-10 `purgeDead` | — |

## Users, Permissions, and Scope

| Actor | Allowed outcomes | Scope rule | Required feature IDs |
|---|---|---|---|
| Guardian (account, linked person with wards) | Create, change, reissue and revoke their own feed; perspectives `self` and `wards` | Own row only (`user_id` = the session user); content: the wards of the `guardian` grants | `people.self` |
| Adult member, participant | Same; perspective `self` | Own row; content: the `self` grant | `people.self` |
| Participant 16+ with an own account (S9.3) | Same as an adult member, for their own sessions | Own row | `people.self` |
| Coach, assistant | Same; perspective `coach` in addition (phase 2) | Own row; content: the `coach` grants, as for `as=coach` | `people.self`, `activities.coach` (checked on create, on update and on every read) |
| Club administrator, coordinator | Their own personal feed, like any member; no section-wide feed; no access to anyone else's feed | Own row only | `people.self` |
| Anyone holding the address (the calendar app, or whoever got it) | Read the feed | The token's club; the holder's current grants | none (sessionless) |
| Operator | Nothing per person | — | — |

- Trusted scope for the member routes comes from `commandContextForRequest` + `trustedScopeOf`, as in
  `GET /api/activities/calendar`.
- **System scope (Ask First Q-CF10, approved 2026-12-20 on PR #1804):** the feed read runs one read-only, index-backed system-scope lookup of
  `activities_calendar_feeds.token_hash`.
  - It runs in one DI service (`activities/services/calendar-feeds.ts`), after the D-024 host lookup
    (`clubCorePublicSite.clubForHost`).
  - It narrows every further query at once to the found feed's tenant and organization, which must equal the host's
    club.
  - It returns at most one row.
  - The same service reads the found club's restriction (`clubCore.accessState.restrictedClubOf`, for that tenant only).
    The `AGENTS.md` list of readers of the club access state names its readers, so this is a new reader.
  - Both need a new entry in the `AGENTS.md` exception list (proposed wording in *Rollout*), as Q-IL05 did for
    invitation links.
- Staff never see, list or revoke another person's feed address.
  - A club administrator who needs a feed stopped (for example in a guardianship dispute) ends the grant (the
    guardianship), which empties the ward's part of the feed on the next read, or blocks the account, which ends the
    feed.
  - No staff "stop this person's feed" action (Q-CF13, resolved 2026-12-20).
- The member routes are not added to `apiPathAllowedWhileRestricted`. A member of a restricted club therefore cannot
  change or revoke their feed, but the feed itself already answers 404 there.

## Reuse and Ownership Map

| Capability | Reuse / extend / app-own | Existing module or new module | Integration seam | Why |
|---|---|---|---|---|
| Which sessions a member, guardian or coach sees | reuse, with a small refactor | `activities` `services/calendar.ts` (`memberCalendar`, `staffCalendar`, module-private today) | see *Refactor* below | One definition of "my sessions" for the page and the feed |
| Holder's grants | reuse | `people.scopeService` through the foundation `vereino.scopeProvider` (`grantsForUser`) | foundation scope contract | The only scope provider (DD-F03) |
| Token, hash, inspect, purge | reuse | foundation P-10 `createTokenLinkService`, `tokenLinkColumns` (`@vereino/db`) | DI value `activities.calendarFeeds` | One hashing scheme (REQ-F07) |
| Host → club; club base URL | reuse | `club_core` `clubCorePublicSite.clubForHost` (D-024), `clubOfScope` | DI | The approved slug lookup |
| Club access state | reuse (new reader, Q-CF10) | `club_core` `clubCore.accessState.restrictedClubOf` | DI | A restricted club's members lose access (REQ-CF08) |
| Rate limits | reuse | foundation `metadata.rateLimit`, `enforceSessionlessLimits`, `tokenLimit` | route metadata + handler | S8.6, #738 |
| Profile UI | reuse | `people` spot `vereino:club:profile:sections` | injection widget `activities.injection.profile-calendar-feed` | Same seam as web push and own attendance |
| Anonymisation and account deletion | extend | `activities` departure contributor `people.departure.activities` (`erase` step); `people/services/account-deletion.ts` | delete the feed rows of the person's linked user | REQ-CF08 |
| Data export of a person | extend | `activities` data-export contributor | adds "calendar feed: created, options, last read" (no token, no hash) | Art. 15 completeness |
| Club export / deletion | extend | `ACTIVITIES_CLUB_TABLES` | add `activities_calendar_feeds`; whole rows are exported, hash included, as with `activities_declaration_tokens` | AGENTS.md rule |
| iCalendar writer | app-own | `activities/lib/calendar-feed.ts` (pure, 100 % unit coverage) | — | About 150 lines of RFC 5545 text (escaping, line folding at 75 octets, CRLF); no dependency (Q-CF12) |

**Refactor of the calendar functions (phase 1):**

- export `memberCalendar` and `staffCalendar` to the feed service and narrow their context parameter to `{ container }`;
- give `assertStaffFeature` a `userId` parameter instead of reading `ctx.auth`;
- add a feed mode that skips what the feed never shows: `calledUpChildren` (which loads other children's names under
  `consented`), declarations and policies;
- in feed mode, make `memberPersons('self')` return an empty list instead of throwing when there is no `self` grant.

`readCalendar` keeps its behaviour. TEST-008, TEST-014 and ISSUE-483 are rerun.

## Architecture and Data Flow

```text
Member (phone) -> /club/profile widget -> POST /api/activities/calendar-feed (command activities.calendar_feed.create)
                                       -> activities_calendar_feeds (hash only) -> raw address shown once
                                       -> "Add to calendar" (webcal:// for Apple/Outlook, Google "add by URL" link)

Calendar app (no session) -> GET {club base URL}/api/activities/calendar-feeds/{token}
   -> per-client limit (metadata.rateLimit)
   -> VEREINO_CALENDAR_FEEDS off? 404 (no database read)
   -> per-token limit (tokenLimit, keyed on the token's SHA-256)
   -> clubForHost (D-024)? none: 404
   -> inspect(token_hash, scope = host club) (Q-CF10): not active or not found: 404
   -> restrictedClubOf(tenant)? 404
   -> active holder (user exists, not deleted, not blocked, people.self)? no: 404
   -> grantsForUser + userHasAllFeatures('activities.coach') (phase 2)
   -> memberCalendar(self / guardian) + staffCalendar(coach), feed mode, over the feed window
   -> renderCalendarFeed(entries, options, locale) -> 200 text/calendar
   -> nativeUpdate last_read_on (at most once a day; never fails the read)
```

- **Module boundaries:** everything new is in `activities`.
  - `people` keeps the profile page and the scope provider.
  - `club_core` keeps the host lookup and the access state.
  - The foundation keeps the token primitive and the limiter.
  - There is no cross-module ORM relation: `user_id` is a scalar id.
- **Extension points:** the profile spot, the departure and data-export contributors, the club tables list, and the
  existing purge job.
- **Alternatives considered:**
  - Extending `GET /api/activities/calendar` with `format=ics` and an API key per member. Rejected: the platform's API
    keys are staff credentials with features, far wider than one read.
  - A feed through the member agent channel's OAuth (DD-40). Rejected: calendar apps do not use OAuth for
    subscriptions.
- **Compatibility:** `GET /api/activities/calendar` and `/calendar/{id}` keep their contract; the refactor is internal.
  The new routes and the switch are additive contract surfaces (root `BACKWARD_COMPATIBILITY.md`: new surfaces, no
  breaking change).

## User Journeys

### Journey J-CF01 — A guardian subscribes on an iPhone

1. Ewa, guardian of two KS Victoria players, opens `/club/profile` and finds "Calendar on your phone". It is also
   reachable from the "Add to my phone's calendar" link on `/club/calendar`, and from the profile's jump list.
2. The section explains in two sentences what the calendar will show and that anyone with the link can read it. Ewa
   keeps the defaults (her children's sessions; no place, no names) and taps "Turn on".
3. The section shows "Add to iPhone or Outlook" (a `webcal://` address), "Add to Google Calendar", and "Copy link". She
   taps the first, iOS asks whether to subscribe, and the next sessions appear in her calendar as "U10 · Training".
4. Failures:
   - A second create (a double tap) answers 409, and the section shows the existing feed.
   - A network error keeps the button and shows the error state.
   - Once she leaves the page, the address is never shown again; "Reissue" makes a new one.

### Journey J-CF02 — A session is cancelled

1. The coach cancels Thursday's U10 training. The cancellation notice goes out as it does today (in-app, e-mail, push).
2. On its next fetch, Ewa's calendar shows "Cancelled: U10 · Training" (`STATUS:CANCELLED`). The profile section says
   that calendars refresh on their own schedule (Google takes up to about a day), so the notice, not the calendar, is
   the alert.

### Journey J-CF03 — A coach adds the groups they coach (phase 2)

1. Tomasz, coach of U10 and U12, ticks "Sessions of the groups I coach" in the section (shown only with
   `activities.coach`) and saves (`PUT`, version-checked).
2. His work calendar now shows both groups' sessions and the sessions he substitutes in.
3. If he stops coaching, his feed drops them on the next read. A feed with only `coach` and no remaining grants is
   empty, not an error.

### Journey J-CF04 — The link leaked

1. Ewa forwarded the address by mistake. She taps "Reissue" and confirms the dialog ("The old link stops working at
   once; you must add the new one to your calendar"). The old token answers 404, and the new address is shown once.
2. "Turn off" revokes the feed without issuing a new address. Both actions are audited commands.

### Journey J-CF05 — Access ends

1. Any of these events changes the next read:
   - a guardianship ends, or a ward leaves the group: the feed shows fewer sessions;
   - the account is blocked or deleted: 404;
   - the person is anonymised: 404;
   - the club becomes read-only or is deleted: 404;
   - the operator turns `VEREINO_CALENDAR_FEEDS` off: 404;
   - the holder's password is changed, set by staff, reset or copied from a linked club: the feed is revoked, 404
     (REQ-CF09).
2. Calendar apps keep the last events they fetched until their next successful fetch, and some keep them after a 404
   (risk R-CF3).

## UI and Interaction Contracts

| Surface / route | Purpose and primary actions | Data source / mutations | Closest installed reference | Canonical shell / components | Required states | Requirement IDs |
|---|---|---|---|---|---|---|
| `/club/profile` section "Calendar on your phone" (widget `activities.injection.profile-calendar-feed` on `vereino:club:profile:sections`, with an anchor in `ProfileJumpList`) | Turn on; choose perspectives and options; add to a calendar; copy; reissue; turn off; "Last checked by your calendar: {date}" | `GET`, `POST`, `PUT`, `DELETE /api/activities/calendar-feed`; `POST /api/activities/calendar-feed/reissue` | `web_push/components/ProfilePushSection.tsx` (same spot; same `available` config pattern) | `MemberShell` page of `people`; `@vereino/ui` section card, switches, `ErrorSummary` for a failed save; `useConfirmDialog` (`@open-mercato/ui/backend/confirm-dialog`, already used on `/club` pages) for reissue and turn off | loading; off (empty: an explanation and "Turn on"); on; address shown once; error; 409 conflict (stale version: reload and say so); not available (section hidden); keyboard; a11y | REQ-CF01, REQ-CF05, REQ-CF06 |
| `/club/calendar` | A text link "Add to my phone's calendar" to the profile section | `GET /api/activities/calendar-feed` (`available`) | `/club/calendar` header actions | existing page | hidden while `available` is false | REQ-CF01 |

### UI architecture

| Role | Navigation groups in order | Dashboard / injected widgets | Login-to-primary-task flow |
|---|---|---|---|
| Guardian, member, coach (phone) | `/club` → Profile | the profile section widget | Profile → "Turn on" → "Add to iPhone or Outlook" / "Add to Google Calendar" (3 taps) |
| Club administrator | no admin surface in this spec | — | — |

| Surface / widget | Empty state guidance and action | Responsive behavior | Keyboard / focus behavior |
|---|---|---|---|
| Profile section | "Your club's sessions in your phone's calendar. Anyone who has the link can see the times, so keep it to yourself." and a "Turn on" button | Single column at 375 px; full-width buttons; the address in a read-only field with a copy button | After "Turn on", focus moves to the address heading; copying announces "Link copied" (`aria-live="polite"`); dialogs trap focus and return it |

### `/club/profile` — section "Calendar on your phone"

```text
┌────────────────────────────────────────────┐
│ Calendar on your phone                     │
│ Your sessions in your phone's own calendar.│
│ Anyone with the link sees the times.       │
│ Show: [x] My children's sessions           │
│       [ ] My own sessions                  │
│       [ ] Groups I coach   (phase 2, coach)│
│ [ ] Show the place   [ ] Show first names  │
│ ── after "Turn on": ───────────────────────│
│ [Add to iPhone or Outlook]                 │
│ [Add to Google Calendar]                   │
│ [https://victoria.…/calendar-feeds/…][Copy]│
│ Last checked by your calendar: yesterday   │
│ Calendars refresh on their own (Google: up │
│ to a day). Cancellations also come as      │
│ notices.                                   │
│ [Save]  [Reissue link]  [Turn off]         │
└────────────────────────────────────────────┘
```

- **Behavior:**
  - Perspectives default to those the user holds: `wards` when they have wards, `self` when they take part themselves.
    `coach` is off by default, even for coaches. An option the user cannot use is not shown.
  - The address appears only in the response of create or reissue. Afterwards the section shows "Link active since
    {date}" and offers Reissue.
  - "Add to Google Calendar" opens `https://calendar.google.com/calendar/render?cid={webcal address}`; this is verified
    per client in TEST-CF08 (Q-CF02).
  - `PUT` sends `updatedAt`; a 409 reloads the section and says the settings changed elsewhere.
  - Turn off and reissue ask for confirmation first.
  - The section says that a password change or reset turns the link off (REQ-CF09); the member's password screen
    (`/club/profile/password`) says the same before the change.
- **Widget rules:** the widget makes no call the caller would be refused.
  - `GET /api/activities/calendar-feed` answers 200 with `available: false` while the switch is off (the web push
    `available` pattern), and the widget hides on that.
  - The route's only feature is `people.self`, which every member holds. The coach option appears only when
    `available.coach` is true. (Lesson `club-spot-widgets-hide-themselves-when-refused`.)
- **Responsive and accessibility:** phone first at 375 px; every control labelled. The form has no required fields.
  At least one perspective must be ticked, which is shown as a group error with `FIELD_GROUP_ATTRIBUTE`.
- **Localization:**
  - The UI texts are `activities.calendarFeed.*` in `activities/i18n/en.json` and `pl.json`.
  - The feed's own texts (activity type labels, "Cancelled: ", the expiry reminder, "Details in Vereino") use the
    locale stored on the feed row: the member's UI locale at creation, which `PUT` can change.
- **Design system and theming:** `@vereino/ui` member components and Tailwind tokens; no hard-coded colours; checked in
  light and dark.

## Data Models

### `activities_calendar_feeds` (new; Ask First migration Q-CF11, approved 2026-12-20)

| Field | Type / nullability | Scope / index | Sensitive / encrypted | Lifecycle and validation |
|---|---|---|---|---|
| `id` | uuid, required | primary key | no | The database default; P-10 `issue` flushes before returning, so a reissue reads the new id only after `issue` returns (lesson `orm-created-row-has-no-id-before-flush`) |
| `tenant_id` / `organization_id` | uuid, required | composite scope index | no | trusted scope at creation |
| `user_id` | uuid, required | unique partial index (`tenant_id`, `organization_id`, `user_id`) where `deleted_at` is null | no (an id) | the session user at creation; never changed |
| `token_hash` | text, required | unique index (the DD-35 lookup key) | a hash of a secret; never logged | P-10 `tokenLinkColumns` |
| `expires_at`, `used_count`, `last_used_at` | P-10 `until_expiry` columns | — | no | `expires_at` = creation + TTL (Q-CF07). `used_count` and `last_used_at` stay unused, because the feed never redeems |
| `perspectives` | text[], required, non-empty; values `self`, `wards`, `coach` | — | no | validated on create and update (`coach` from phase 2) |
| `show_place` | boolean, default false | — | no | Q-CF03 |
| `show_first_names` | boolean, default false | — | no | Q-CF04 |
| `locale` | text, required | — | no | the member's UI locale at creation; changeable with `PUT` |
| `last_read_on` | date, nullable | — | no (a date; no address) | `nativeUpdate … WHERE last_read_on IS DISTINCT FROM :today`; does not touch `updated_at` (an S8.6 deviation, Q-CF10) |
| `created_at`, `updated_at`, `deleted_at` | timestamps | — | no | `updated_at` is the optimistic-lock version; `deleted_at` = revoked |

- The table joins `ACTIVITIES_CLUB_TABLES` in the same PR. The club export holds whole rows, hash included, as it does
  for `activities_declaration_tokens`; a restored club's feeds keep working.
- There is no encryption-map entry: the row holds no personal data beyond the user id, and the token hash is a one-way
  SHA-256 of 32 random bytes (P-10).
- **Retention:**
  - A dead feed (revoked or expired) is deleted by `purgeDead` after the dead-link cutoff, inside the existing club job
    `activities:purge-declaration-links`. There is no new job key, so `SWEEP_SCHEDULES` does not change.
  - Anonymisation (the departure contributor's `erase` step, person → `Person.userId`) and account deletion delete the
    user's rows at once.
- Nothing is ever copied from sessions, and no existing data is migrated.

## API, Command, and Error Contracts

All routes are custom guarded routes (not `makeCrudRoute`), with per-method `metadata` and `openApi`. The new route
contracts were Ask First (Q-CF10) and were approved by the owner on PR #1804 on 2026-12-20.

| Method / command | Path / ID | Auth and feature gate | Input | Success response / event | Errors and concurrency | Requirement IDs |
|---|---|---|---|---|---|---|
| `GET` | `/api/activities/calendar-feed` | auth + `people.self` | — | 200 `{ available: { enabled, self, wards, coach }, feed: { id, perspectives, showPlace, showFirstNames, locale, createdAt, expiresAt, lastReadOn, updatedAt } \| null }`; while the switch is off, `enabled: false` and `feed: null` | 401 | REQ-CF06 |
| `POST` / `activities.calendar_feed.create` | `/api/activities/calendar-feed` | auth + `people.self`; `coach` also needs `activities.coach` | `{ perspectives, showPlace?, showFirstNames? }` | 201 `{ feed, address, webcalAddress }` (the address appears only here and in reissue) | 404 `calendar_feeds_disabled`; 409 `calendar_feed_exists`; 422 `calendar_feed_perspectives_invalid`; 403 `scope_denied` (`coach` without the feature) | REQ-CF01 |
| `PUT` / `activities.calendar_feed.update` | `/api/activities/calendar-feed` | as for create | `{ perspectives, showPlace, showFirstNames, locale, updatedAt }` | 200 `{ feed }` | 404 (no live feed, or disabled); 409 version conflict; 422 | REQ-CF03, REQ-CF05 |
| `POST` / `activities.calendar_feed.reissue` | `/api/activities/calendar-feed/reissue` | as for create | `{ updatedAt }` | 200 `{ feed, address, webcalAddress }`; the old row is revoked and a new one issued in one transaction | 404; 409 | REQ-CF06 |
| `DELETE` / `activities.calendar_feed.revoke` | `/api/activities/calendar-feed` | auth + `people.self` | `{ updatedAt }` | 204 | 404; 409 | REQ-CF06 |
| `GET` | `/api/activities/calendar-feeds/{token}` | none (sessionless); `metadata.rateLimit` per client (Q-CF05); per-token `tokenLimit(…, 'read')` | path token | 200 `text/calendar; charset=utf-8`; `Cache-Control: private, no-store`; `X-Robots-Tag: noindex`; `Referrer-Policy: no-referrer` (a `next.config.ts` header entry for the path, as for other token paths) | 404 (uniform; see the data flow); 429 with `Retry-After` | REQ-CF02…REQ-CF05, REQ-CF07, REQ-CF08 |

- The commands are not undoable, and `buildLog` returns `replayable: false`. The log holds the feed id, perspectives
  and options, never the address or the hash (lesson `command-input-with-secrets-is-not-replayable`). The raw token
  exists only in the command result returned to the route.
- **Isolation probes (D-034):**
  - `inventory/activities.json` gets the four member routes, with `read` and `foreign-ref` probes: a club B session user
    sees only their own feed.
  - The feed route is declared `"probe": "exempt"`, with a `why`: the probe harness has no per-request host, and the
    route answers only on a club's own address. This follows the `account_links` handoff routes.
  - The cross-club proof for the feed route is TEST-CF06, run through `startClubDomainApp()`.
  - `seed-activities.ts` gets one feed per club.
- **The feed document:**
  - `VCALENDAR` header: `PRODID:-//Vereino//Calendar feed//EN`, `VERSION:2.0`, `CALSCALE:GREGORIAN`, `METHOD:PUBLISH`,
    `X-WR-CALNAME:{club name} · Vereino`, `REFRESH-INTERVAL;VALUE=DURATION:PT2H`, `X-PUBLISHED-TTL:PT2H`.
  - One `VEVENT` per session, holding `UID`, `DTSTAMP`, `DTSTART`, `DTEND`, `SUMMARY`, `DESCRIPTION`, `URL`, `STATUS`
    and `LAST-MODIFIED` (rules in *Domain Vocabulary*).
  - `LOCATION` appears only with `show_place`: the place name, plus the address of a club place or typed venue. Never
    coordinates.
  - Club texts (group, activity, place and event names) are escaped per RFC 5545, and lines are folded at 75 octets
    with CRLF.

## Events, Jobs, Notifications, and Cross-Module Flows

| Trigger | Producer | Consumer | Side effect | Retry / idempotency / audit behavior |
|---|---|---|---|---|
| Daily club job `activities:purge-declaration-links` (existing) | `activities` | `activities.calendarFeeds.purgeDead` | dead feeds deleted | idempotent delete; logged with counts only |
| `people.departure.activities` `erase` (anonymisation; existing contributor) | `people` | `activities` | the feeds of the person's linked user deleted | runs in the erasure's transaction |
| Account deletion (`people/services/account-deletion.ts`) | `people` | `activities` (the same deletion, through the contributor) | the user's feeds deleted; until then the active-holder check already answers 404 | existing contract |
| Club data export / delete (`club_core`) | `club_core` | `ACTIVITIES_CLUB_TABLES` | rows exported / deleted | existing contract |
| Person data export | `people` | `activities` data-export contributor | feed metadata listed | existing contract |
| `auth.password.changed` (platform; the user's own change or one set by staff) and `auth.password.reset.completed` (the reset link) | `auth` | `activities:revoke-calendar-feeds-on-password-changed`, `…-on-password-reset` | the user's live feeds in the club revoked (`deleted_at` set; REQ-CF09, #1954) | persistent subscribers, delivered inline after the change and retried by the worker; idempotent (a second run finds no live feed); logs counts only |
| `account_links.password.copied` (new, #1954; after `account_links.password.copy` copied a person's own new password into their linked account in one club; payload `id`, `membershipId`, `userId`, `tenantId`, `organizationId` of that club) | `account_links` | `activities:revoke-calendar-feeds-on-linked-password-copied` | the linked account's live feeds in that club revoked | as above |

Before #1954 there was no new event, notification or club job; that change adds the event `account_links.password.copied`. Cancellation and change notices stay as they are and remain the
alert.

## Security, Privacy, and Compliance

- **Authorization:** the member routes check a feature and touch only the caller's own row. The feed read checks the
  holder's current account, grants and features on every read. Never a role name.
- **Tenant isolation:** host club → the token's club must match → every query is narrowed to that tenant and
  organization. TEST-CF06 proves that a foreign token and a foreign host answer 404.
- **S8.6 deviations (part of Q-CF10, approved 2026-12-20):** the feed `GET` writes `last_read_on`, at most once a day. Every other S8.6 rule
  for token pages holds. The alternative is to drop "last checked" from the profile.
- **Threat model:**

| Threat | Mitigation | Residual |
|---|---|---|
| Guessing a token | a 256-bit random token; 404 for anything unknown; per-client and per-token rate limits | none in practice |
| The address leaks (forwarded, a screenshot, a shared family calendar, a breach at a calendar provider) | minimum content by default; expiry (Q-CF07); reissue and turn off; "last checked" helps only partly, because Google's fetchers are shared | the leaked feed shows times (and, if chosen, the place and first names) until revoked. `X-WR-CALNAME` names the club, which hints at the place (lawyer item L-CF1) |
| The token in logs | the route never logs the path or the token; the limiter keys on the token's SHA-256 (`tokenLimit`); the edge proxy's access log already carries other links' tokens, and `docs/ops/edge-proxy.md` step 7 adds this path to the short-retention note | the proxy's own logs, for their retention period |
| Referrer leak | calendar apps send no referrer; the feed path gets `Referrer-Policy: no-referrer`; the profile page shows the address only as page text, never in its URL (it has the global `strict-origin-when-cross-origin`) | none |
| Shared fetchers (Google) | `metadata.rateLimit` counts per client address **across the whole instance**, not per club, and until `RATE_LIMIT_TRUST_PROXY_DEPTH` is measured every client shares one counter (`asvs-checklist.md` V2.4, A-8). The per-client budget is therefore sized for fetchers (Q-CF05), the per-token layer (60 a minute, `TOKEN_READ_LIMIT`) is the real cap, and `edge-proxy.md` step 7 exempts or sizes this path at the edge | measured on staging (TEST-CF08) |
| Load | estimate: 1,000 feeds across an instance × at most 12 fetches a day (`PT2H`; Google fetches less often) = 12,000 reads a day, about 0.14 a second on average. Each read is one bounded calendar read (77 days, the same queries as `/club/calendar` without names of other children, declarations or policies) | peaks are measured with the pilot seed in phase 1 |
| Content injection through club texts | RFC 5545 escaping and folding in a pure, fully unit-tested writer | none |
| A revoked or ended feed still shows events | calendar apps keep the last copy until the next successful fetch, and some keep it after a 404 | documented in the profile text |

- **Sensitive data:** no encryption-map change; no contact data, health data or declarations. A child's first name and
  the place appear only by the member's choice. The phase that ships the feed adds a processing activity to
  [`ropa.md`](../../docs/compliance/ropa.md), a row to the DPIA, and a row to *Sessionless route inventory* in
  [`asvs-checklist.md`](../../docs/compliance/asvs-checklist.md). Production use waits for L-CF1.
- **Minors:** a minor without an own account has no feed. A participant 16+ with an own account (S9.3) may turn one on
  for their own sessions. R10 (no payments for minors) is untouched: the feed holds no payment data.
- **⚠ Lawyer items (for the batched list in `docs/compliance/legal-verification.md`; not decided here; the owner left
  them with the lawyer on 2026-12-20, and they gate only the production switch):**
  - **L-CF1** — A link that anyone holding it can read exposes a child's training times (and, if the guardian chooses,
    the place and the child's first name; the calendar's name shows the club).
    - Is the minimum content (group, kind, times, status) acceptable on the guardian's own opt-in, with the place and
      first names as the guardian's further choices?
    - Must the club's information text or the privacy notice say that the guardian's calendar provider (Google, Apple,
      Microsoft) receives these data on the guardian's instruction?
  - **L-CF2** — Is the default "off until the member turns it on" (opt-in) required? May a participant 16+ with an own
    account turn on their own feed without a guardian?
  - **L-CF3** — Retention: is it enough to delete a revoked or expired feed after the dead-link cutoff, and a departed
    user's feeds at once? Must `last_read_on` be mentioned anywhere?
- Production enablement (`VEREINO_CALENDAR_FEEDS` on production) waits for L-CF1 and L-CF2. Staging and building are not
  blocked.

## Integration Coverage

TEST-CF01…TEST-CF07 and TEST-CF11 run the app on club addresses (`startClubDomainApp()`); on the default host the feed
route always answers 404.

| Test ID | Level | Setup / fixture | Actions | Assertions | Requirement IDs |
|---|---|---|---|---|---|
| TEST-CF01 | integration (API) | KS Victoria fixture: a guardian with two wards in U10 and U12; one other child in U10 | create a feed (`wards`); fetch the address without a session | 201 with the address once; `GET` never returns it again; the ICS lists exactly the wards' sessions in the window; no other child's name, no coach name, no phone or e-mail, no `LOCATION`; the S8.6 headers | REQ-CF01, REQ-CF02, REQ-CF05 |
| TEST-CF02 | integration (API) | as TEST-CF01 | cancel one session, move another, delete a third, mark a fourth `needsReschedule`; fetch again | `STATUS:CANCELLED` with the "Cancelled: " prefix; the moved session keeps its `UID` with new times; the deleted one is gone; `TENTATIVE` for the fourth | REQ-CF04 |
| TEST-CF03 | integration (API) | as TEST-CF01 | end the guardianship of one ward; remove the other ward from U12 from a later date | the next fetch shows only what the grants allow; an active holder with no grants gets a valid empty calendar | REQ-CF02 |
| TEST-CF04 | integration (API) | a feed is on | `PUT` the options (place, first names); `PUT` with a stale `updatedAt`; fetch (which writes `last_read_on`), then `PUT` with the version read before the fetch; reissue; revoke; create with `coach` | `LOCATION` and `(Ola, Kuba)` appear; 409 on the stale version; no 409 caused by the fetch; after reissue the old token is 404 and the new one 200; 404 after revoke; the action log holds no address or hash; `coach` → 422 in phase 1 | REQ-CF05, REQ-CF06 |
| TEST-CF05 | security | a feed token | unknown, malformed, expired (clock fixture), revoked token; the switch off; the club `read_only`; the account blocked; the account deleted; the instance's base host | every case answers 404 with the same body, never 410; nothing written; the captured server log of the run contains no token | REQ-CF07, REQ-CF08 |
| TEST-CF06 | security (D-034) | two clubs, a feed in each | club A's token on club B's address, and the reverse; the member routes as a club B user | 404; club B's user sees only their own feed; `ISSUE-628-cross-club-isolation` stays green with the new inventory rows | REQ-CF07 |
| TEST-CF07 | security (rate limit) | the test limiter opt-in (`x-om-test-rate-limit`) | exceed the per-token limit | 429 with `Retry-After`; the log holds the key prefix only; the route family added to `ISSUE-738-sessionless-rate-limits` | REQ-CF07 |
| TEST-CF08 | manual QA (staging) | one guardian feed (phase 1); one coach feed (phase 2) | subscribe with Google Calendar (Android, through calendar.google.com), Apple Calendar (iOS), and Outlook (iOS and Android); cancel and move a session | each client shows the sessions, and shows the cancellation after its own refresh; the measured refresh times go into the run log and the profile text | REQ-CF01, REQ-CF04 |
| TEST-CF09 | UI (browser) | a guardian (phase 1); a coach (phase 2) | `/club/profile` at 375 px, in en and pl, light and dark: turn on, copy, reissue, turn off; keyboard only; the switch off | the states listed in *UI*; axe clean; focus and live-region announcements; the section and the calendar link hidden while the switch is off; no 403 or 404 in the console (ISSUE-483 rule); the coach option only for the coach | REQ-CF01, REQ-CF03, REQ-CF06 |
| TEST-CF10 | integration (API) | a coach of U10 who substitutes once in U12 (phase 2) | create with `coach`; withdraw `activities.coach` | the coached group's sessions and the substituted session appear; without the feature they disappear on the next read, and create with `coach` answers 403 | REQ-CF03 |
| TEST-CF12 | integration (API) | two guardians of one child in club A, each with a feed; one of them linked into club B with a feed there (#1954) | an ordinary sign-out; the own password change at A; a password set by staff; a reset through the e-mail link | the sign-out keeps the feed; each password event revokes that holder's feeds (404), the own change also in the linked club B; the other guardian's feed answers throughout | REQ-CF09 |
| TEST-CF11 | integration (API) | a feed in each of two clubs | anonymise the person; delete another user's account; `club_core delete-club` the second club (staging fixture) | the rows are gone and the tokens answer 404; the first club's other feeds are untouched | REQ-CF08 |
| unit | unit | `activities/lib/calendar-feed.ts` | escaping, folding, CRLF, UTC times, title, status and description rules, the expiry reminder event, the window | 100 % line, branch and function coverage | REQ-CF04, REQ-CF05 |

## Implementation Phases

### Phase 1 — A guardian's and a member's own feed

- **Depends on:** answers to Q-CF01…Q-CF07 and Q-CF10…Q-CF12 (the Ask First items), all given by the owner on PR
  #1804 on 2026-12-20.
- **Outcome:** a guardian or an adult member subscribes their phone's calendar to their own and their wards' sessions,
  and can revoke and reissue the link.
- **Why this order / value delivered:** guardians are the riskiest assumption (A07) and the largest group. The coach
  perspective reuses everything this phase builds.
- **Deliverables:**
  - the migration and entity `activities_calendar_feeds`, plus its entry in `ACTIVITIES_CLUB_TABLES`;
  - the DI value `activities.calendarFeeds` (P-10);
  - `lib/calendar-feed.ts` (the writer and rules) with unit tests;
  - `services/calendar-feeds.ts` (the one system-scope lookup and the active-holder check);
  - the refactor of the calendar functions;
  - the four commands and the member routes; the validator refuses `coach` in this phase;
  - the feed route and its `next.config.ts` header entry;
  - the purge in the existing job;
  - the departure (`erase`), account-deletion and data-export contributions;
  - the profile widget with its jump-list anchor, and the calendar page link;
  - i18n in en and pl;
  - the isolation inventory and seed;
  - the `AGENTS.md` exception entry;
  - `ropa.md`, the DPIA, the `asvs-checklist.md` inventory row and `edge-proxy.md` step 7.
- **Independent slices / estimated commits:** (a) the writer and rules (pure); (b) the table, commands and member
  routes; (c) the feed route and the lookup; (d) the widget and texts. About 5 commits.
- **Requirements closed:** REQ-CF01, REQ-CF02, REQ-CF04…REQ-CF08.
- **Tests:** TEST-CF01…TEST-CF07, TEST-CF11, the guardian parts of TEST-CF08 and TEST-CF09, and the unit tests.
- **Validation:**
  - `yarn db:generate` (reviewed, and applied only after approval);
  - `yarn generate`;
  - `yarn verify`;
  - `yarn test:integration:vereino --filter <ID>` for each new spec file, and for `ISSUE-628-cross-club-isolation`,
    `ISSUE-738-sessionless-rate-limits`, `TEST-008`, `TEST-014` and `ISSUE-483`.
- **Exit gate:**
  - on staging, a guardian feed is subscribed on an iPhone and in Google Calendar and shows a cancellation after the
    client's refresh (TEST-CF08 recorded);
  - every probe is green;
  - the widget is checked at 375 px, in both locales, in light and dark.

### Phase 2 — The coach's groups

- **Depends on:** the phase 1 exit gate.
- **Outcome:** a coach or assistant adds the sessions of the groups they coach and the sessions they substitute in.
- **Why this order / value delivered:** coaches plan around jobs and other clubs. The phase is small because the feed,
  the token and the UI already exist.
- **Deliverables:**
  - the `coach` perspective in the validator;
  - the feed read through `staffCalendar` (feed mode), with the `activities.coach` check on every read;
  - the option in the widget, and its texts.
- **Independent slices / estimated commits:** 1–2 commits.
- **Requirements closed:** REQ-CF03.
- **Tests:** TEST-CF10, the coach parts of TEST-CF08 and TEST-CF09, and unit-test additions.
- **Validation:** as in phase 1, without a migration.
- **Exit gate:** a coach's feed on staging shows their groups and a substituted session, and loses them when the
  feature is withdrawn.

## Requirement Traceability

| Requirement | Journey / surface | Data/API/event contracts | Phase | Tests | Acceptance criterion |
|---|---|---|---|---|---|
| REQ-CF01 | J-CF01, profile section | `POST /api/activities/calendar-feed` | 1 | TEST-CF01, TEST-CF08, TEST-CF09 | AC-CF01 |
| REQ-CF02 | J-CF01, J-CF05 | feed route, `grantsForUser` | 1 | TEST-CF01, TEST-CF03 | AC-CF02 |
| REQ-CF03 | J-CF03 | `perspectives: coach`, `staffCalendar` | 2 | TEST-CF10, TEST-CF08, TEST-CF09 | AC-CF03 |
| REQ-CF04 | J-CF02 | ICS `STATUS`, `UID` | 1 | TEST-CF02, TEST-CF08, unit | AC-CF04 |
| REQ-CF05 | J-CF01 | `show_place`, `show_first_names`, the writer | 1 | TEST-CF01, TEST-CF04, unit | AC-CF05 |
| REQ-CF06 | J-CF04 | `PUT`, `reissue`, `DELETE` | 1 | TEST-CF04, TEST-CF09 | AC-CF06 |
| REQ-CF07 | — | token, limits, isolation | 1 | TEST-CF05, TEST-CF06, TEST-CF07 | AC-CF07 |
| REQ-CF08 | J-CF05 | active-holder check, departure and account deletion, access state, switch, club deletion | 1 | TEST-CF05, TEST-CF11 | AC-CF08 |
| REQ-CF09 | J-CF05 | password subscribers, `account_links.password.copied`, profile and password texts | #1954 | TEST-CF12 | AC-CF09 |

## Rollout, Migration, and Rollback

- **Migration:** one additive table (Ask First Q-CF11, approved 2026-12-20 on PR #1804). Generated with `yarn db:generate`, reviewed, and applied only
  after the owner's approval (given 2026-12-20 on PR #1804). It is never run against a dev or real database to validate it.
- **`AGENTS.md` exception (Ask First Q-CF10, approved 2026-12-20 on PR #1804 in this wording; added to `AGENTS.md` by
  the phase 1 PR):** "The calendar subscription feed spec
  (`.ai/specs/2026-12-19-vereino-calendar-subscription-feed.md`) adds the lookup of
  `activities_calendar_feeds.token_hash` in `activities/services/calendar-feeds.ts`
  (`GET /api/activities/calendar-feeds/{token}`, only on a club's own address, after the D-024 host lookup). It returns
  at most one feed, which must belong to the host's club, and narrows every further query to that feed's tenant and
  organization; the same service reads that club's access state through `clubCore.accessState.restrictedClubOf` for the
  found tenant only."
- **Switch:** `VEREINO_CALENDAR_FEEDS` (unset = off). On for staging from phase 1. On for production only after L-CF1
  and L-CF2 are answered and the owner decides. `docs/ops/` gets a short page, as `web-push.md`.
- **Rollback:**
  - Switch off: every feed answers 404, the widget hides, and the table stays.
  - Full rollback: drop the table with a down migration, after the switch has been off. Calendar apps keep their last
    copy.
- **Observability:** counts of live feeds, and 429s per limiter prefix, in the existing logs. No per-person metrics.

## Risks and Tradeoffs

| Risk / tradeoff | Impact | Mitigation / detection | Residual risk |
|---|---|---|---|
| R-CF1 Google refreshes subscriptions only every few hours, up to a day | a family trusts the calendar and misses a same-day cancellation | the profile text says so; the notices stay the alert; cancellations are marked, not removed | accepted; measured in TEST-CF08 |
| R-CF2 Android has no one-tap subscribe in the Google Calendar app | guardians on Android may fail to subscribe | the "Add to Google Calendar" link through calendar.google.com; TEST-CF08 on Android; a short help text | some Android users give up; watched through live-feed counts |
| R-CF3 A revoked or ended feed keeps old events on the phone | the member sees sessions they no longer belong to | the profile text; most clients clear them on the next fetch | depends on the client |
| R-CF4 A leaked address | a stranger sees a child's training times | minimum content, opt-in, expiry, reissue; L-CF1 | lasts until the member notices |
| R-CF5 Feed reads load the database | slow pages during polling peaks | a bounded window, a lighter feed mode, the per-token limit; the load estimate in *Security*; peaks measured with the pilot seed in phase 1 | low |
| R-CF6 The calendar refactor breaks `/club/calendar` | a wrong member calendar | the refactor only exports the functions, narrows their context and adds a feed mode; TEST-008, TEST-014 and ISSUE-483 are rerun | low |
| R-CF7 Shared fetcher addresses hit the per-client limit | Google stops updating many feeds across the instance at once | the per-client limit sized for fetchers (Q-CF05); the per-token layer; the edge rule in step 7; a staging measurement | medium until measured |

## Acceptance Criteria

- [ ] **AC-CF01** — A KS Victoria guardian turns the feed on from `/club/profile` and subscribes on iOS and in Google
  Calendar in at most three taps from the profile; the address is shown once. — open: the address shown once is proven by TEST-CF01 and TEST-CF09; subscribing on real iOS and Google Calendar is the manual staging check TEST-CF08 (#1875)
- [x] **AC-CF02** — The feed lists exactly the sessions `/club/calendar` would show the guardian for `self` and their
  wards in the window, and follows grant changes on the next read. — #1827, PR #1829: `activities/TEST-CF01-calendar-feed-content-and-changes.spec.ts`, `activities/TEST-CF03-calendar-feed-follows-grants.spec.ts` (#1875)
- [x] **AC-CF03** — A coach's feed with `coach` lists their coached and substituted sessions while they hold
  `activities.coach`, and none after the feature is withdrawn. — #1852, PR #1855: `activities/TEST-CF10-calendar-feed-coach-groups.spec.ts`; the refusal of `coach` without the feature in `activities/TEST-CF04-calendar-feed-options-and-lifecycle.spec.ts` (#1875)
- [x] **AC-CF04** — A cancelled session shows as cancelled, a moved one keeps its `UID` with new times, and a deleted one
  disappears. — #1827, PR #1829: TEST-CF02 in `activities/TEST-CF01-calendar-feed-content-and-changes.spec.ts`, the ICS writer's unit tests in `activities/lib/__tests__/calendar-feed.test.ts` (#1875)
- [x] **AC-CF05** — With the default options, no event holds a person's name, contact data, place, declaration or staff
  free text. The place and the wards' first names appear only when the member has turned them on. — #1827, PR #1829: `activities/TEST-CF01-calendar-feed-content-and-changes.spec.ts`, `activities/TEST-CF04-calendar-feed-options-and-lifecycle.spec.ts`, the ICS writer's unit tests in `activities/lib/__tests__/calendar-feed.test.ts` (#1875)
- [x] **AC-CF06** — Revoke and reissue stop the old address at once, and the profile shows the last read date. — #1827, PR #1829: `activities/TEST-CF04-calendar-feed-options-and-lifecycle.spec.ts`, `activities/TEST-CF09-calendar-feed-profile-ui.spec.ts` (#1875)
- [x] **AC-CF07** — Unknown, malformed, revoked, expired and foreign-host tokens answer the same 404; the limits answer
  429; the cross-club tests pass; no log line holds a token. — #1827, PR #1829: `activities/TEST-CF05-calendar-feed-refusals.spec.ts` (TEST-CF05, TEST-CF07), `activities/TEST-CF06-calendar-feed-cross-club.spec.ts`, the route family in `ISSUE-738-sessionless-rate-limits` (#1875)
- [x] **AC-CF08** — A blocked or deleted account, anonymisation, a restricted or deleted club, and the switch turned off
  each end the feed. — #1827, PR #1829: `activities/TEST-CF05-calendar-feed-refusals.spec.ts`, `activities/TEST-CF11-calendar-feeds-leave-with-the-account-and-the-club.spec.ts` (#1875)
- [x] **AC-CF09** — A password change, a staff-set password, a reset and a linked club's copy each end the holder's
  feeds; an ordinary sign-out keeps them; another guardian's feed of the same child stays. — #1954: `activities/TEST-CF12-calendar-feeds-end-with-the-password.spec.ts`
- [ ] The profile section matches its reference (`ProfilePushSection`) and uses the shared member components, semantic
  tokens, and complete loading, empty, error, conflict, keyboard, accessibility, responsive, light and dark states.
- [ ] Every affected API and UI path has self-contained integration coverage, and `yarn verify` passes.

## Final Compliance Report

| Check | Status | Evidence / resolution |
|---|---|---|
| Applicable `AGENTS.md` files and routed guides/skills reviewed | pass | `AGENTS.md` (system-scope exceptions, club tables, isolation probes, spot widgets, secrets in commands), `.ai/guides/spec-delivery.md`, `om-spec-writing`, foundation spec P-10, engineering standards S8.6 |
| Data models, APIs, events, UI, and tests are internally consistent | pass | *Requirement Traceability*; a fresh-context review on 2026-12-20, with its findings applied |
| Every workflow completes end to end without a catch-all integration phase | pass | J-CF01…J-CF05 across phases 1 and 2 |
| Platform-native reuse and extension points were chosen before custom code | pass | *Reuse and Ownership Map*; the only app-owned code is the ICS writer and the feed table |
| UI contracts identify references, canonical components, and theme/state coverage | pass | *UI and Interaction Contracts* |
| Every phase has dependencies, bounded slices, tests, value, and an observable exit gate | pass | *Implementation Phases* |
| Open Questions answered and Ask First items approved | pass | owner decision 2026-12-20 on PR #1804: Q-CF01…Q-CF13 resolved; Ask First Q-CF10, Q-CF11, Q-CF12 approved; L-CF1…L-CF3 stay with the lawyer and gate only the production switch |

Verdict: `Ready for implementation` — `VEREINO_CALENDAR_FEEDS` on production waits for the lawyer's answers to L-CF1 and
L-CF2 (and L-CF3 for retention); staging and building are not blocked.

## Open Questions

Each question carries a recommended default. Ask First items are marked ⚠. All questions were resolved by the owner on
PR #1804 on 2026-12-20: the Ask First items Q-CF10…Q-CF12 approved, every other question with its recommended default.

| ID | Question | Owner | Blocking? | Resolution / decision date |
|---|---|---|---|---|
| Q-CF01 | Does the feed ship for the first club (replacing Q-048's "after 1.0, inside the agent channel"), or wait until the first club has run for a month? | Władek Kuć | phases 1, 2 | **Resolved 2026-12-20** (owner, PR #1804, recommended default accepted): build phase 1 now and run it on staging behind `VEREINO_CALENDAR_FEEDS`; turn it on in production once L-CF1 and L-CF2 are answered |
| Q-CF02 | Which calendars must work before release? | Władek Kuć | phase 1 | **Resolved 2026-12-20** (owner, PR #1804, recommended default accepted): Google Calendar on Android (through calendar.google.com), Apple Calendar on iOS, and Outlook on iOS and Android (TEST-CF08); desktop clients as they come |
| Q-CF03 | Is the place shown, and if so, by default? | Władek Kuć (lawyer L-CF1) | phase 1 | **Resolved 2026-12-20** (owner, PR #1804, recommended default accepted): off by default, and the member may turn it on (name and address, never coordinates) |
| Q-CF04 | Are the wards' first names shown, so a parent of two sees whose session it is? | Władek Kuć (lawyer L-CF1) | phase 1 | **Resolved 2026-12-20** (owner, PR #1804, recommended default accepted): off by default, and the guardian may turn it on; never another child's name |
| Q-CF05 | The window and the limits: which days does the feed cover, and how many reads does it allow? | Władek Kuć | phase 1 | **Resolved 2026-12-20** (owner, PR #1804, recommended default accepted): from 14 days back to 62 days ahead. Per token, 60 reads a minute (`TOKEN_READ_LIMIT`). Per client address, 600 a minute for this route across the instance (shared calendar fetchers), re-measured on staging |
| Q-CF06 | One feed per member, or one per ward (a colour per child)? | Władek Kuć | phase 1 | **Resolved 2026-12-20** (owner, PR #1804, recommended default accepted): one per member per club; per-ward feeds later, if guardians ask |
| Q-CF07 | How long does an address live? | Władek Kuć | phase 1 | **Resolved 2026-12-20** (owner, PR #1804, recommended default accepted): 365 days, with a reminder event in the feed during the last 14 days; renewing means reissuing |
| Q-CF08 | An instance switch only, or also a club setting so that a club can keep the feed off? | Władek Kuć | no | **Resolved 2026-12-20** (owner, PR #1804, recommended default accepted): the instance switch only (no migration); a club setting when a club asks |
| Q-CF09 | One combined feed across a guardian's clubs (`account_links`)? | Władek Kuć | no | **Resolved 2026-12-20** (owner, PR #1804, recommended default accepted): not in this spec; one feed per club |
| Q-CF10 | ⚠ Ask First: the sessionless token lookup and the new reader of the club access state (a new `AGENTS.md` exception; wording in *Rollout*); the new route contracts (`/api/activities/calendar-feed`, `/reissue`, `/api/activities/calendar-feeds/{token}`) with their isolation inventory, the feed route `exempt` and proven by TEST-CF06; and the S8.6 deviation (`last_read_on` written by the feed `GET`) | Władek Kuć | phases 1, 2 | **Resolved 2026-12-20** (owner, PR #1804): **Ask First approved** — the sessionless token lookup and the new reader of the club access state, with the new `AGENTS.md` exception in the wording under *Rollout*; the routes `/api/activities/calendar-feed` (`GET`, `POST`, `PUT`, `DELETE`), `/reissue` and `/api/activities/calendar-feeds/{token}` with their isolation inventory; the feed route `exempt` and proven by TEST-CF06; the S8.6 deviation (`last_read_on` written by the feed `GET`) |
| Q-CF11 | ⚠ Ask First: the migration that adds `activities_calendar_feeds` (columns in *Data Models*) | Władek Kuć | phases 1, 2 | **Resolved 2026-12-20** (owner, PR #1804): **Ask First approved** — the migration that adds `activities_calendar_feeds` |
| Q-CF12 | ⚠ Ask First: write the ICS text in Vereino (about 150 lines, fully unit-tested) instead of adding a dependency such as `ical-generator` | Władek Kuć | phase 1 | **Resolved 2026-12-20** (owner, PR #1804, Ask First approved): no new dependency |
| Q-CF13 | Do staff need an action to stop a person's feed (for example in a custody dispute), beyond ending the guardianship or blocking the account? | Władek Kuć | no | **Resolved 2026-12-20** (owner, PR #1804, recommended default accepted): no; ending the grant empties the ward's part of the feed at once |

## Changelog

Each change is its own file in `.ai/specs/changelog/2026-12-19-vereino-calendar-subscription-feed/`
(`YYYY-MM-DD-<slug>.md`, one `| date | change |` row). Never add rows to this section; the first entry is
`2026-12-19-initial-draft.md`.
