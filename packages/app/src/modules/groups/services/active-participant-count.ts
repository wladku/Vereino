// `groupsActiveParticipantCount` (pilot register spec *Domain Vocabulary* → Active players of a month, DD-PR06, Q-PR06;
// #994): the one number `pilot_register` reads from a club — the distinct people with at least one `participant`
// membership that overlaps the window, in groups that are not deleted. A person in several groups counts once; adults
// and children count alike; coaches and assistants do not count. Only the integer leaves `groups`: no id, no name.
// `pilot_register` resolves it with `hasRegistration`, so the module stays optional on both sides.
import type { EntityManager } from '@mikro-orm/postgresql'

/** The DI token `pilot_register` reads (`GROUPS_ACTIVE_PARTICIPANT_COUNT` in `pilot_register/services/snapshots.ts`). */
export const GROUPS_ACTIVE_PARTICIPANT_COUNT = 'groupsActiveParticipantCount'

export type ActiveParticipantCountScope = { tenantId: string; organizationId: string }

/** A window of calendar dates (`YYYY-MM-DD`, both inclusive): usually one month. */
export type ActiveParticipantWindow = { from: string; to: string }

export type ActiveParticipantCount = {
  count(em: EntityManager, scope: ActiveParticipantCountScope, window: ActiveParticipantWindow): Promise<number>
}

export const activeParticipantCount: ActiveParticipantCount = {
  async count(em, scope, window) {
    const rows = await em.execute<Array<{ count: number | string }>>(
      `select count(distinct m.person_id) as count
         from groups_memberships m
         join groups_groups g on g.id = m.group_id and g.tenant_id = m.tenant_id and g.organization_id = m.organization_id
        where m.tenant_id = ? and m.organization_id = ?
          and m.deleted_at is null and g.deleted_at is null
          and m.role = 'participant'
          and m.valid_from <= ?
          and (m.valid_to is null or m.valid_to >= ?)`,
      [scope.tenantId, scope.organizationId, window.to, window.from],
    )
    return Number(rows[0]?.count ?? 0)
  },
}
