// A guardian's final "yes" written by the pilot seed and the pilot refresh on a near away match (parent lifts demo,
// #1686): the child comes, so the coach's Transport tab lists them without a lift until one is agreed. Written through
// the module's entity, without events, as the seed's other declarations.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { PilotSeedLedger, PilotSeedScope } from '@/modules/foundation'
import { Attendance } from '../data/entities'

const MODULE = 'activities'

/** A guardian's final "yes" for a child by link; a live row of the child on the session is kept as it is. */
export async function declareYes(
  em: EntityManager,
  scope: PilotSeedScope,
  ledger: PilotSeedLedger,
  entry: { key: string; occurrenceId: string; personId: string; guardianId: string },
): Promise<void> {
  const { occurrenceId, personId } = entry
  await ledger.ensure(
    em,
    { key: entry.key, module: MODULE, entity: 'Attendance' },
    async () => {
      const row = em.create(Attendance, {
        ...scope,
        occurrenceId,
        personId,
        declared: 'yes',
        declaredByPersonId: entry.guardianId,
        declaredAt: new Date(),
        declarationStatus: 'final',
        source: 'link',
      })
      await em.persist(row).flush()
      return row.id
    },
    async () => (await em.findOne(Attendance, { ...scope, occurrenceId, personId, deletedAt: null }))?.id ?? null,
  )
}

