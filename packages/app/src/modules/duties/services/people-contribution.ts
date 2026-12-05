// The `duties` contributions to `people` (volunteer duty spec REQ-VD08, Q-VD06a — default applied on #1079,
// 2026-12-03; #1126): `people` declares both contracts and reads them with `hasRegistration`; `duties` registers them in
// `di.ts`.
// - export: the subject's own sign-ups with the slot's name, session and window;
// - departure: the person's future active sign-ups are `withdrawn` on `apply` (places freed under the slot lock) and the
//   section's coordinators are told after the commit; `erase` deletes every sign-up of the person (an active one frees
//   its place first) and clears the person's id from the slots and sign-ups of other people.
import { LockMode } from '@mikro-orm/core'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { PersonDataExportContributor } from '../../people/services/data-export'
import type { DepartureContributor } from '../../people/services/departure'
import { DutySignup, DutySlot } from '../data/entities'
import { adjustTaken } from '../data/queries'
import { DUTIES_EXPORT_ACTIVITY, DUTIES_EXPORT_MODULE, signupExportRow } from '../lib/data-export'
import { clubDate, clubTimeZone, sectionCoordinators } from './directory'
import { enqueueNotices, publishNotices, type DutyNotice } from './notify'
import { endSignup, slotRef } from './reconcile'

/** The tokens `people` reads (`dataExportContributorToken('duties')`, `departureContributorToken('duties')`). */
export const DUTIES_DATA_EXPORT_CONTRIBUTOR = 'people.dataExport.duties'
export const DUTIES_DEPARTURE_CONTRIBUTOR = 'people.departure.duties'

type Scope = { tenantId: string; organizationId: string }

export function createDataExportContribution(): PersonDataExportContributor {
  return {
    async export(em, subject) {
      const scope = { tenantId: subject.tenantId, organizationId: subject.organizationId }
      const signups = await em.find(
        DutySignup,
        { ...scope, personId: subject.personId },
        { orderBy: { createdAt: 'asc', id: 'asc' } },
      )
      const slotIds = [...new Set(signups.map((row) => row.slotId))]
      const slots =
        slotIds.length > 0
          ? await em.find(
              DutySlot,
              { ...scope, id: { $in: slotIds } },
              { fields: ['id', 'name', 'occurrenceId', 'clubEventId'] },
            )
          : []
      const byId = new Map(slots.map((slot) => [slot.id, slot]))
      const rows = signups.map((row) => signupExportRow(row, byId.get(row.slotId) ?? null))
      return {
        sections:
          rows.length > 0
            ? [
                {
                  module: DUTIES_EXPORT_MODULE,
                  table: 'duties_signups',
                  activity: DUTIES_EXPORT_ACTIVITY,
                  portable: true,
                  rows,
                },
              ]
            : [],
        actorCounts: [],
      }
    },
  }
}

/** The person's future active sign-ups, withdrawn with their places freed; the coordinators' notices. */
export async function withdrawFutureSignups(
  container: AwilixContainer,
  em: EntityManager,
  scope: Scope,
  personId: string,
  now: Date,
): Promise<DutyNotice[]> {
  const signups = await em.find(DutySignup, {
    ...scope,
    personId,
    active: true,
    deletedAt: null,
    slotStartsAt: { $gt: now },
  })
  if (signups.length === 0) return []
  const timeZone = await clubTimeZone(container, scope, em)
  const today = clubDate(now, timeZone)
  const notices: DutyNotice[] = []
  for (const signup of signups) {
    const slot = await em.findOne(
      DutySlot,
      { ...scope, id: signup.slotId, deletedAt: null },
      { lockMode: LockMode.PESSIMISTIC_WRITE },
    )
    endSignup(signup, 'withdrawn', now, null)
    if (!slot) continue
    if (slot.status === 'open') await adjustTaken(em, scope, slot.id, -1)
    notices.push({
      kind: 'volunteer_left',
      recipients: await sectionCoordinators(container, scope, slot.sectionId, today, em),
      sourceId: signup.id,
      version: now,
      slot: slotRef(slot),
    })
  }
  return notices
}

/** Deletes every sign-up of the person (erasure) and clears their id from other rows. */
export async function eraseDutiesOf(em: EntityManager, scope: Scope, personId: string) {
  const active = await em.find(DutySignup, { ...scope, personId, active: true }, { fields: ['id', 'slotId'] })
  for (const row of active) {
    const slot = await em.findOne(
      DutySlot,
      { ...scope, id: row.slotId },
      { lockMode: LockMode.PESSIMISTIC_WRITE, fields: ['id', 'status', 'taken'] },
    )
    if (slot && slot.taken > 0) await adjustTaken(em, scope, slot.id, -1)
  }
  const signups = await em.nativeDelete(DutySignup, { ...scope, personId })
  let cleared = 0
  for (const [table, column] of [
    ['duties_slots', 'created_by_person_id'],
    ['duties_signups', 'assigned_by_person_id'],
    ['duties_signups', 'decided_by_person_id'],
  ] as const) {
    const result = await em.execute(
      `update "${table}" set "${column}" = null where "${column}" = ? and "tenant_id" = ? and "organization_id" = ?`,
      [personId, scope.tenantId, scope.organizationId],
      'run',
    )
    cleared += (result as { affectedRows?: number }).affectedRows ?? 0
  }
  return [
    { table: 'duties_signups', rows: signups },
    { table: 'duties_slots', rows: cleared },
  ].filter((entry) => entry.rows > 0)
}

export function createDepartureContribution(container: AwilixContainer): DepartureContributor {
  return {
    preview: () => Promise.resolve({ items: [], warnings: [], blockers: [] }),
    async apply(em, subject) {
      const scope = { tenantId: subject.tenantId, organizationId: subject.organizationId }
      const now = new Date()
      const notices: DutyNotice[] = []
      for (const personId of subject.personIds) {
        notices.push(...(await withdrawFutureSignups(container, em, scope, personId, now)))
      }
      await em.flush()
      const dispatchIds = await enqueueNotices(
        container,
        em,
        scope,
        { userId: null, actingRole: 'system', personId: null },
        notices,
      )
      return {
        snapshot: null,
        changes: dispatchIds.map((id) => ({ kind: 'duties.dispatch', recordId: id, action: 'created' as const })),
      }
    },
    undo: () => Promise.resolve([]),
    async afterCommit(changes, ctx, undo) {
      if (undo) return
      const ids = changes.filter((change) => change.kind === 'duties.dispatch').map((change) => change.recordId)
      await publishNotices(ctx.container, { tenantId: ctx.tenantId, organizationId: ctx.organizationId }, ids)
    },
    async hasHistory(em, subject) {
      const scope = { tenantId: subject.tenantId, organizationId: subject.organizationId }
      return (await em.count(DutySignup, { ...scope, personId: subject.personId })) > 0
    },
    async erase(em, subject) {
      const scope = { tenantId: subject.tenantId, organizationId: subject.organizationId }
      return { touched: await eraseDutiesOf(em, scope, subject.personId), kept: [] }
    },
  }
}
