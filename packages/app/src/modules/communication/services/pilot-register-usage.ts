// `pilotRegisterUsage.communication` (operator usage statistics spec *Metric catalogue*, DD-US02; #1400): the message
// counts of one club day, read in the club's own scope for `pilot_register`'s daily usage step (resolved there with
// `hasRegistration`): original messages (`kind = 'message'`, not revisions or tombstones) created that day in any
// thread, by the audience of the role they were written in (`lib/usage-audience.ts`). Counts only: no text, no id.
import type { EntityManager } from '@mikro-orm/postgresql'
import { usageDayBounds, type PilotRegisterUsageContributor } from '@vereino/core'
import { messageCounts } from '../lib/usage-audience'

export const COMMUNICATION_PILOT_REGISTER_USAGE = 'pilotRegisterUsage.communication' as const

export const communicationUsage: PilotRegisterUsageContributor<EntityManager> = {
  async count(em, scope, request) {
    const { from, to } = usageDayBounds(request.day, request.timeZone)
    const rows = await em.execute<Array<{ acting_role: string; count: number | string }>>(
      `select acting_role, count(*) as count
         from communication_thread_messages
        where tenant_id = ? and organization_id = ?
          and kind = 'message'
          and created_at >= ? and created_at < ?
        group by acting_role`,
      [scope.tenantId, scope.organizationId, from, to],
    )
    return messageCounts(rows)
  },
}
