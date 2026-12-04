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
- **Entry fees (phase 3, #1113; DD-OE09, DD-OE10, BR-OE7, BR-OE8).** Accepting an entry (and adding one by hand)
  fixes the fee of the confirmed tier (`standard`, `member` for an individual entry, `partner`) and creates a
  `payments` charge `{ sourceType: 'event_entry', payee: 'club' }` in the same transaction through the optional
  `payments.chargeService` (`services/fees.ts`; the contract is declared there again, as `facilities` does). The payer
  is a team and its club or the guardian, never the child. `open_events_entries` keeps `fee_tier`, `fee_amount`, the
  cached `fee_state` (`none`, `due`, `paid`, `cancelled`), `fee_paid_at` and `charge_id`. "Paid in cash" / "Paid by
  transfer" (`POST /api/open_events/entries/{id}/fee`, `open_events.entries.record_fee`) records the whole fee through
  `recordSourcePayment`; cash is held by the organiser until their next cash handover (D-042). A withdrawal before
  the deadline and a cancelled event cancel the charge; after the deadline a withdrawal keeps it open and the organiser
  cancels it by hand (`POST /api/open_events/entries/{id}/fee/cancel`). A paid charge stays: the organisers are told
  (`open_events.paid_fee_after_cancel`) and M-OE3 lists "Paid fees of cancelled entries"; a refund is the treasurer's.
  Nothing is collected online. The charges outlive the entries under R1.
