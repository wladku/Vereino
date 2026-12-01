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
