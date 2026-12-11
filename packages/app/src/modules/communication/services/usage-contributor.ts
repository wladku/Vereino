// `pilotRegisterUsage.communication` (operator usage statistics spec *Proposed Solution* point 4, *Metric catalogue*,
// DD-US02; #1396): the original messages (`kind = 'message'`) created during the club day in any thread, split by the
// author's acting role into `messages.staff` and `messages.family` (`lib/usage-roles.ts`). `pilot_register`'s daily
// club job reads it with `hasRegistration` in the club's scope. One grouped count; only integers leave.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { PilotRegisterUsageContributor } from '@vereino/core'
import { foldMessageCounts } from '../lib/usage-roles'

export const communicationUsageContributor: PilotRegisterUsageContributor<EntityManager> = {
  async count(em, scope, request) {
    const rows = await em.execute<Array<{ acting_role: string; count: number | string }>>(
      `select acting_role, count(*) as count
         from communication_thread_messages
        where tenant_id = ? and organization_id = ?
          and kind = 'message'
          and created_at >= ? and created_at < ?
        group by acting_role`,
      [scope.tenantId, scope.organizationId, request.from, request.to],
    )
    return foldMessageCounts(rows.map((row) => ({ actingRole: row.acting_role, count: Number(row.count) })))
  },
}
