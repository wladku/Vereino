// The tables `lifts` holds for a club (many clubs spec phase 4, REQ-M06, DD-M09; parent lifts spec REQ-LF13, #922):
// `club_core export-club` exports and `club_core delete-club` deletes every row of the club's tenant in them, through
// the contributor `di.ts` registers. A new table with a `tenant_id` column is added here, or both commands refuse to run.
export const LIFTS_CLUB_TABLES: readonly string[] = [
  'lifts_offers',
  'lifts_requests',
  'lifts_request_children',
  'lifts_notice_acknowledgements',
]
