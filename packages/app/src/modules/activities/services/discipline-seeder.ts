// `activities.disciplineSeeder` (any-discipline spec DD-AD11, *Architecture*; #1503): the first time a section of a club
// gets a discipline whose template offers `competition`, the club gets the attendance policy row of that type
// (`guardian_confirm`, like a tournament). Called by `club_core.sections.create/update` with the command's
// EntityManager, inside its transaction, next to `groups.disciplineSeeder`. Idempotent per policy key: a row that
// exists — also a soft-deleted one the club removed on purpose — is never touched again.
import type { EntityManager } from '@mikro-orm/postgresql'
import { disciplineTemplate, type DisciplineId } from '@vereino/core'
import { AttendancePolicy } from '../data/entities'
import { disciplinePolicies, policyKey } from '../lib/policy'

/** The DI token `club_core` resolves (`club_core/services/discipline-contracts.ts` `ACTIVITIES_DISCIPLINE_SEEDER`). */
export const ACTIVITIES_DISCIPLINE_SEEDER = 'activities.disciplineSeeder'

export type ActivitiesDisciplineSeedQuery = { tenantId: string; organizationId: string; discipline: DisciplineId }

export const disciplineSeeder = {
  async seed(em: EntityManager, query: ActivitiesDisciplineSeedQuery): Promise<void> {
    const policies = disciplinePolicies(disciplineTemplate(query.discipline).eventTypes)
    if (policies.length === 0) return
    const scope = { tenantId: query.tenantId, organizationId: query.organizationId }
    const existing = await em.find(AttendancePolicy, { ...scope, scope: 'activity_type' })
    const present = new Set(
      existing.map((row) =>
        policyKey({ scope: row.scope, groupId: row.groupId ?? null, activityType: row.activityType ?? null }),
      ),
    )
    for (const policy of policies) {
      if (present.has(policyKey(policy))) continue
      em.persist(
        em.create(AttendancePolicy, {
          ...scope,
          scope: policy.scope,
          groupId: policy.groupId,
          activityType: policy.activityType,
          minorDeclarationMode: policy.minorDeclarationMode,
          confirmTimeoutHours: policy.confirmTimeoutHours,
          defaultAfterTimeout: policy.defaultAfterTimeout,
        }),
      )
    }
    await em.flush()
  },
}
