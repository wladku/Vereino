// The `lifts` contributions to `people` (parent lifts spec REQ-LF13, Q-LF12; #922): `people` declares both contracts
// and reads them with `hasRegistration`; `lifts` registers them in `di.ts`.
// - export: the subject's own offers and requests (decrypted), the requests they ride in (ids and status only) and
//   their notice acknowledgements;
// - departure: the person's open offers are withdrawn and their own future requests and lifts closed on `apply` (the
//   other side is told after the commit); `erase` deletes every lifts row of the person.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { findWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import type { DataExportRow, PersonDataExportContributor } from '../../people/services/data-export'
import type { DepartureContributor } from '../../people/services/departure'
import { LiftNoticeAck, LiftOffer, LiftPassenger, LiftRequest } from '../data/entities'
import {
  LIFTS_EXPORT_ACTIVITY,
  LIFTS_EXPORT_MODULE,
  acknowledgementExportRow,
  offerExportRow,
  requestExportRow,
} from '../lib/data-export'
import { publishNotices } from './notify'
import { endParticipation, enqueueBySession } from './reconcile'

/** The tokens `people` reads (`dataExportContributorToken('lifts')`, `departureContributorToken('lifts')`). */
export const LIFTS_DATA_EXPORT_CONTRIBUTOR = 'people.dataExport.lifts'
export const LIFTS_DEPARTURE_CONTRIBUTOR = 'people.departure.lifts'

type Scope = { tenantId: string; organizationId: string }

async function requestIdsOf(em: EntityManager, scope: Scope, personId: string): Promise<string[]> {
  const riding = await em.find(LiftPassenger, { ...scope, passengerPersonId: personId }, { fields: ['requestId'] })
  const own = await em.find(LiftRequest, { ...scope, requesterPersonId: personId }, { fields: ['id'] })
  return [...new Set([...riding.map((row) => row.requestId), ...own.map((row) => row.id)])]
}

export function createDataExportContribution(): PersonDataExportContributor {
  return {
    async export(em, subject) {
      const scope = { tenantId: subject.tenantId, organizationId: subject.organizationId }
      const offers = await findWithDecryption(
        em,
        LiftOffer,
        { ...scope, driverPersonId: subject.personId },
        { orderBy: { createdAt: 'asc', id: 'asc' } },
        scope,
      )
      const ids = await requestIdsOf(em, scope, subject.personId)
      const requests =
        ids.length > 0
          ? await findWithDecryption(
              em,
              LiftRequest,
              { ...scope, id: { $in: ids } },
              { orderBy: { createdAt: 'asc', id: 'asc' } },
              scope,
            )
          : []
      const acks = await em.find(
        LiftNoticeAck,
        { ...scope, personId: subject.personId },
        { orderBy: { acknowledgedAt: 'asc', id: 'asc' } },
      )
      const section = (table: string, rows: object[]) => ({
        module: LIFTS_EXPORT_MODULE,
        table,
        activity: LIFTS_EXPORT_ACTIVITY,
        portable: true,
        rows: rows as unknown as DataExportRow[],
      })
      return {
        sections: [
          section(
            'lifts_offers',
            offers.map((row) =>
              offerExportRow({
                id: row.id,
                occurrenceId: row.occurrenceId,
                direction: row.direction,
                status: row.status,
                createdAt: row.createdAt,
                seats: row.seats,
                pickupPlace: row.pickupPlace,
                pickupTime: row.pickupTime,
                note: row.note ?? null,
              }),
            ),
          ),
          section(
            'lifts_requests',
            requests.map((row) =>
              requestExportRow(
                {
                  id: row.id,
                  occurrenceId: row.occurrenceId,
                  direction: row.direction,
                  status: row.status,
                  createdAt: row.createdAt,
                  requesterPersonId: row.requesterPersonId,
                  pickupPlace: row.pickupPlace,
                  message: row.message ?? null,
                },
                subject.personId,
              ),
            ),
          ),
          section('lifts_notice_acknowledgements', acks.map(acknowledgementExportRow)),
        ].filter((entry) => entry.rows.length > 0),
        actorCounts: [],
      }
    },
  }
}

/** Deletes every lifts row of the person (erasure); requests on their offers lose the offer link first. */
export async function eraseLiftsOf(em: EntityManager, scope: Scope, personId: string) {
  const offerIds = (await em.find(LiftOffer, { ...scope, driverPersonId: personId }, { fields: ['id'] })).map(
    (row) => row.id,
  )
  if (offerIds.length > 0) {
    for (const field of ['offer_id', 'target_offer_id', 'proposed_offer_id']) {
      await em.execute(
        `update "lifts_requests" set "${field}" = null where "${field}" in (${offerIds.map(() => '?').join(', ')}) and "tenant_id" = ? and "organization_id" = ?`,
        [...offerIds, scope.tenantId, scope.organizationId],
      )
    }
  }
  const ownRequests = (await em.find(LiftRequest, { ...scope, requesterPersonId: personId }, { fields: ['id'] })).map(
    (row) => row.id,
  )
  const passengersOfOwn =
    ownRequests.length > 0 ? await em.nativeDelete(LiftPassenger, { ...scope, requestId: { $in: ownRequests } }) : 0
  const riding = (
    await em.find(LiftPassenger, { ...scope, passengerPersonId: personId }, { fields: ['requestId'] })
  ).map((row) => row.requestId)
  const passengerRows = await em.nativeDelete(LiftPassenger, { ...scope, passengerPersonId: personId })
  // A request left without passengers goes too (an erased child was its only passenger).
  const orphans: string[] = []
  for (const requestId of [...new Set(riding)].filter((id) => !ownRequests.includes(id))) {
    if ((await em.count(LiftPassenger, { ...scope, requestId })) === 0) orphans.push(requestId)
  }
  const doomed = [...ownRequests, ...orphans]
  const requests = doomed.length > 0 ? await em.nativeDelete(LiftRequest, { ...scope, id: { $in: doomed } }) : 0
  const offers = offerIds.length > 0 ? await em.nativeDelete(LiftOffer, { ...scope, id: { $in: offerIds } }) : 0
  const acks = await em.nativeDelete(LiftNoticeAck, { ...scope, personId })
  return [
    { table: 'lifts_offers', rows: offers },
    { table: 'lifts_requests', rows: requests },
    { table: 'lifts_request_children', rows: passengersOfOwn + passengerRows },
    { table: 'lifts_notice_acknowledgements', rows: acks },
  ].filter((entry) => entry.rows > 0)
}

export function createDepartureContribution(container: AwilixContainer): DepartureContributor {
  return {
    preview: () => Promise.resolve({ items: [], warnings: [], blockers: [] }),
    async apply(em, subject) {
      const scope = { tenantId: subject.tenantId, organizationId: subject.organizationId }
      const now = new Date()
      const dispatchIds: string[] = []
      for (const personId of subject.personIds) {
        const { bySession } = await endParticipation(em, scope, personId, now)
        await em.flush()
        dispatchIds.push(...(await enqueueBySession(container, em, scope, bySession)))
      }
      return {
        snapshot: null,
        changes: dispatchIds.map((id) => ({ kind: 'lifts.dispatch', recordId: id, action: 'created' as const })),
      }
    },
    undo: () => Promise.resolve([]),
    async afterCommit(changes, ctx, undo) {
      if (undo) return
      const ids = changes.filter((change) => change.kind === 'lifts.dispatch').map((change) => change.recordId)
      await publishNotices(ctx.container, { tenantId: ctx.tenantId, organizationId: ctx.organizationId }, ids)
    },
    async hasHistory(em, subject) {
      const scope = { tenantId: subject.tenantId, organizationId: subject.organizationId }
      const offers = await em.count(LiftOffer, { ...scope, driverPersonId: subject.personId })
      if (offers > 0) return true
      return (await requestIdsOf(em, scope, subject.personId)).length > 0
    },
    async erase(em, subject) {
      const scope = { tenantId: subject.tenantId, organizationId: subject.organizationId }
      return { touched: await eraseLiftsOf(em, scope, subject.personId), kept: [] }
    },
  }
}
