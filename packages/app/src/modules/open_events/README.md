# `open_events` — open tournaments and camps (E37)

Open tournaments spec `.ai/specs/2026-12-02-vereino-open-tournaments-external-sign-up.md` (decision D-052), phase 1
(E37-S02, #1111). The module and its additive migrations were pre-approved by the owner on #1075 (2026-12-02); the
additive changes to `activities` and `club_core` follow the default applied on #1080 (Q-OE03, 2026-12-03).

| Area | What |
| --- | --- |
| Tables | `open_events_events` (the sign-up settings of one club event, 1:1 by `club_event_id`; the contact shown to entrants encrypted; cached `event_starts_at` / `event_ends_at`, `cancelled_at`), `open_events_categories` (kind, birth years, places, three fees in minor units) |
| Pure logic | `lib/setup.ts` (the set-up rules, the category plan, partner clubs), `lib/organisers.ts` (BR-OE5), `lib/board.ts` (open / closed / cancelled, full), `lib/list.ts` (upcoming first, paging) |
| Commands | `open_events.events.save` (undoable; the settings and the whole category list) |
| Member routes | `GET /api/open_events/events` (the club events the caller organises), `GET|PUT /api/open_events/events/{clubEventId}` |
| Public routes | `GET /api/open_events/public/{club}/events/{event}/board` (the sign-up block; 404 while sign-up is off) |
| Pages | M-OE1 `/club/open-events` (list; the Today tile comes with phase 2), M-OE2 `/club/open-events/[clubEventId]/setup` |
| Widgets | P-OE1 sign-up block (no button yet) on `vereino:public:event:actions` of `club_core`'s public club event page |
| DI | reads `activities.clubEventFacts`, `clubCorePublicSite`, `clubCoreSettings`, `clubCoreDirectory` (institutions of type `club`), `people.personDirectory` (coaches and coordinators by name) |
| Subscribers | `activities.club_event.updated|cancelled` → the cached span and the cancellation of the open event |
| ACL | `open_events.entries.manage` (coordinator, coach; narrowed by BR-OE5), `open_events.manage` (club administrator) |

Rules:

- **Organisers (BR-OE5, DD-OE12).** The club administrators, the coordinators of the club event's section (every
  coordinator for a whole-club event) and up to five named coaches or coordinators. Anyone else gets 404 like an
  unknown event. Only administrators and the section's coordinators name organisers.
- **Nothing is public by default.** `signup_enabled` starts false; sign-up opens only on a public, planned club event
  with a deadline at most the event's start and at least one category.
- **No counts in public.** The block says "full" without numbers (Q-OE05).
