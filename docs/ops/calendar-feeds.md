# Calendar on your phone (calendar feeds)

Issues #1827 (E56-S02, phase 1) and #1852 (E56-S03, phase 2), spec [`2026-12-19-vereino-calendar-subscription-feed.md`](../../.ai/specs/implemented/2026-12-19-vereino-calendar-subscription-feed.md),
epic E56 (#1771). A guardian or an adult member turns on a personal calendar address in `/club/profile` →
*Calendar on your phone*. Their own calendar app (Google Calendar, Apple Calendar, Outlook) then reads the sessions of
their own and their wards' groups — and, for a coach who ticks it, the sessions of the groups they coach and the
sessions they stand in for (phase 2) — from 14 days back to 62 days ahead, on its own schedule. Vereino sends nothing; the
app fetches `GET /api/activities/calendar-feeds/{token}` on the club's own address.

| | |
|---|---|
| Switch | `VEREINO_CALENDAR_FEEDS=on`; anything else is off. Off: every feed address answers 404, the profile section and the `/club/calendar` link are hidden, the stored feeds stay |
| Production | **off** until the lawyer answers L-CF1 and L-CF2 ([`legal-verification.md`](../compliance/legal-verification.md)) and the owner decides; staging and the integration runner turn it on |
| Address | a 256-bit random token, stored only as its SHA-256 hash (`activities_calendar_feeds.token_hash`); shown once when issued or reissued, never again, never logged or audited. It answers only on its own club's address (`https://<slug>.<VEREINO_CLUB_DOMAIN>`); the instance's own address and another club's answer 404 |
| Lifetime | 365 days; from 14 days before the end the calendar shows an all-day reminder to reissue. A reissue or turn-off ends the old address at once |
| Content | group, kind of session, start and end, and the status (`CANCELLED` with a "Cancelled: " prefix, `TENTATIVE` for a session that needs a new time). The place (name and address) and the wards' first names only when the member ticks them. Never another child, a coach, a phone, an e-mail or a declaration |
| Grants | computed on every read from the holder's current grants: an ended guardianship or membership drops the sessions at the next read. The coached groups need `activities.coach` on every read: a coach whose role ends loses them at the next read (the feed stays, empty if nothing else is chosen). A blocked, closed or deleted account, a club in `read_only` (club access state) or the switch off answer 404 |
| Limits | per client address 600 a minute across the instance (Google's fetchers share addresses); per token 60 a minute (`TOKEN_READ_LIMIT`). Both answer 429 with `Retry-After` |
| Headers | `Cache-Control: private, no-store`, `X-Robots-Tag: noindex`, `Referrer-Policy: no-referrer` (`next.config.ts`) |
| Retention | [`retention.md`](../compliance/retention.md) R32: dead feeds are deleted 30 days after they ended by `activities:purge-declaration-links`; a closed account's feeds at once (subscriber `activities:delete-calendar-feeds-on-account-closed`) |

## Switching it on (staging)

1. Set `VEREINO_CALENDAR_FEEDS=on` on the app service (the worker and scheduler do not need it) and redeploy.
2. Check the edge proxy: the path `/api/activities/calendar-feeds/*` is never challenged and not limited below the
   app's limits ([`edge-proxy.md`](edge-proxy.md) step 7).
3. Turn a feed on as a test guardian on the club's own address, subscribe to it in Google Calendar (through
   calendar.google.com) and on an iPhone, cancel a session and note how long each client takes to show it (TEST-CF08;
   the times go into the run log).
4. Phase 2 exit gate: turn a feed on as a test coach with "Sessions of the groups I coach", assign them as the
   substitute of one session of another group, and check that the calendar shows both groups' sessions; end their
   coach role and check that the sessions are gone after the next refresh (TEST-CF08, coach part).

## Rollback

- Switch off: set `VEREINO_CALENDAR_FEEDS` to anything but `on`. Every address answers 404 and the section hides;
  calendar apps keep their last copy until their next fetch, and some keep it after a 404.
- Full rollback: after the switch has been off, the migration's `down()` drops `activities_calendar_feeds`.
