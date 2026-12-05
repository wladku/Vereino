// The tables `duties` holds for a club (many clubs spec phase 4, REQ-M06, DD-M09; volunteer duty spec REQ-VD08, #1126):
// `club_core export-club` exports and `club_core delete-club` deletes every row of the club's tenant in them, through
// the contributor `di.ts` registers. A new table with a `tenant_id` column is added here, or both commands refuse to run.
export const DUTIES_CLUB_TABLES: readonly string[] = [
  'duties_settings',
  'duties_slots',
  'duties_signups',
  'duties_templates',
]
