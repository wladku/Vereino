// The tables this module holds for a club (many clubs spec phase 4, REQ-M06, DD-M09; open tournaments spec *Data
// Models*; #1111, #1112, #1114): `club_core export-club` exports and `club_core delete-club` deletes every row of the club's
// tenant in them, through the contributor the module registers in `di.ts`.
export const OPEN_EVENTS_CLUB_TABLES: readonly string[] = [
  'open_events_events',
  'open_events_categories',
  'open_events_entries',
  'open_events_confirmation_links',
  'open_events_entry_links',
  'open_events_category_stats',
  'open_events_standings',
]
