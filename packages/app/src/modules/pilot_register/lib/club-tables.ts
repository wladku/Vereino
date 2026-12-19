// The tables `pilot_register` declares to the club offboarding catalogue (many clubs spec DD-M09; pilot register spec
// *Retention*; #993, #994). `club_core export-club` and `delete-club` read and delete only rows whose `tenant_id` is the
// club's tenant; every register row lives in the operator tenant, so a club's export carries none and its deletion
// keeps the row (the `club_core.club.deleted` subscriber marks it ended). Listed so the catalogue check covers them.
export const PILOT_REGISTER_CLUB_TABLES: readonly string[] = [
  'pilot_register_pilots',
  'pilot_register_snapshots',
  'pilot_register_tiers',
]

/**
 * The usage table created by `Migration20261210070546_pilot_register`, whose entity moved to the Enterprise module
 * `usage_statistics` (#1750). The migration stays, so every database has the table: a build with that module lets the
 * module declare it; a build without it still has to cover it, or `export-club` and `delete-club` refuse
 * (`tables_not_covered`). Never both, since a table claimed twice stops the catalogue.
 */
export const LEFT_USAGE_TABLE = 'pilot_register_usage_days'
export const USAGE_MODULE_ID = 'usage_statistics'

/** The tables `pilot_register` declares, given the ids of the registered modules. */
export function pilotRegisterClubTables(moduleIds: readonly string[]): readonly string[] {
  if (moduleIds.includes(USAGE_MODULE_ID)) return PILOT_REGISTER_CLUB_TABLES
  return [...PILOT_REGISTER_CLUB_TABLES, LEFT_USAGE_TABLE]
}
