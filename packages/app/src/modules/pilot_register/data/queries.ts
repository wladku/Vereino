// SQL of `pilot_register` that reaches beyond its own tables (pilot register spec *Users, Permissions, and Scope* →
// exception 2; Q-PR02, approved by default on #984, 2026-12-01; #993).
import type { EntityManager } from '@mikro-orm/postgresql'

export type ClubKey = { tenantId: string; organizationId: string }

/**
 * Every club the instance runs jobs for: the clubs of `foundation_club_jobs` (the DD-M07 key), ids and scope only.
 * Shell only (`pilot_register backfill`); each further read runs in that one club's scope.
 */
export async function clubsWithJobState(em: EntityManager): Promise<ClubKey[]> {
  const rows = await em.execute<{ tenant_id: string; organization_id: string }[]>(
    `select distinct tenant_id, organization_id from foundation_club_jobs order by tenant_id, organization_id`,
  )
  return rows.map((row) => ({ tenantId: row.tenant_id, organizationId: row.organization_id }))
}

/**
 * The id of the club's own settings row (`club_core_club_settings`), read in that club's scope, or null; the lapse step
 * of the daily job hands it to `club_core.clubs.offboard` (phase 4, #1027). No other column is read.
 */
export async function clubSettingsIdOf(em: EntityManager, club: ClubKey): Promise<string | null> {
  const rows = await em.execute<{ id: string }[]>(
    `select id from club_core_club_settings where tenant_id = ? and organization_id = ? and deleted_at is null limit 1`,
    [club.tenantId, club.organizationId],
  )
  return rows[0]?.id ?? null
}
