// The tables `web_push` holds for a club (many clubs spec phase 4, REQ-M06, DD-M09; web push spec REQ-WP13, #1123):
// `club_core export-club` exports and `club_core delete-club` deletes every row of the club's tenant in them, through
// the contributor `di.ts` registers. A new table with a `tenant_id` column is added here, or both commands refuse to run.
export const WEB_PUSH_CLUB_TABLES: readonly string[] = [
  'web_push_subscriptions',
  'web_push_preferences',
  'web_push_deliveries',
]
