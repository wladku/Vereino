// The tables this module holds for a club (many clubs spec phase 4, REQ-M06, DD-M09; guardian account spec *Data
// Models*, BR-GA11; #1139): `club_core export-club` exports and `club_core delete-club` deletes every row of the club's
// tenant in them, through the contributor the module registers in `di.ts`. The rows the club's account links leave in
// other clubs are removed by the club deletion's part beyond the tenant (`services/club-data.ts`).
export const ACCOUNT_LINKS_CLUB_TABLES: readonly string[] = [
  'account_links_memberships',
  'account_links_handoffs',
  // Phase 4 (#1142): the merge requests of the club as the receiving club.
  'account_links_merge_requests',
]
