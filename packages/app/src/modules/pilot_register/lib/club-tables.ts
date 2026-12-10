// The tables `pilot_register` declares to the club offboarding catalogue (many clubs spec DD-M09; pilot register spec
// *Retention*; #993, #994). `club_core export-club` and `delete-club` read and delete only rows whose `tenant_id` is the
// club's tenant; every register row lives in the operator tenant, so a club's export carries none and its deletion
// keeps the row (the `club_core.club.deleted` subscriber marks it ended). Listed so the catalogue check covers them.
// The usage rows (operator usage statistics spec DD-US13, #1400) live in the operator tenant too: a club's deletion
// keeps them with its register row.
export const PILOT_REGISTER_CLUB_TABLES: readonly string[] = [
  'pilot_register_pilots',
  'pilot_register_snapshots',
  'pilot_register_tiers',
  'pilot_register_usage_days',
]
