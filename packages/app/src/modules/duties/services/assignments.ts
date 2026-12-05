// Assignments with acceptance (volunteer duty spec REQ-VD14, VD-D05, VD-D10, J-VD04; phase 4, #1129): the picker of
// **Assign** — the eligible people of a slot's audience who are not on it, with full names, for the staff who manage the
// slot — and the expiry the 15-minute `duties:tick` runs: an assignment nobody answered by its deadline (or by the slot's
// start, which a move may bring forward) ends as `expired`, its place is freed and the assigner is told. The caller owns
// the expiry's transaction, enqueues the returned notices and emits the events after the commit.
import { LockMode } from '@mikro-orm/core'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import type { Scope } from '@vereino/core'
import { dutiesErrors } from '../api/errors'
import { targetOfSlot } from '../commands/shared'
import { DutySignup, DutySlot } from '../data/entities'
import { adjustTaken } from '../data/queries'
import { pageOf, type Page } from '../lib/my-duties'
import { assignmentExpired, fullName, slotOpen, transition } from '../lib/rules'
import { peopleOnSlot } from './circle'
import { findPersons, type DutiesScope } from './directory'
import type { DutyNotice } from './notify'
import { endSignup, slotRef } from './reconcile'
import type { DutiesOn } from './session'

export type Candidate = {
  personId: string
  fullName: string
  /** The person holds another duty at an overlapping time (assigning answers 409 `duties_overlap`). */
  overlap: boolean
}

export type CandidatesQuery = { q: string | null; page: number; pageSize: number }

/** Lower-case without diacritics, so "lukasz" finds "Łukasz". */
function folded(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/ł/g, 'l')
    .replace(/Ł/g, 'L')
    .toLocaleLowerCase('pl')
}

/**
 * `GET /api/duties/slots/{id}/candidates`: the eligible adults of the slot's audience who are not on it, by name, for
 * the staff who manage the slot. Anyone else, an unknown or another club's slot: 404. A slot that no longer takes
 * people: 409 `duties_slot_closed`.
 */
export async function readCandidates(
  ctx: CommandRuntimeContext,
  caller: { scope: DutiesScope; grants: Scope; personId: string | null },
  on: DutiesOn,
  slotId: string,
  query: CandidatesQuery,
  now: Date = new Date(),
): Promise<Page<Candidate>> {
  const em = ctx.container.resolve<EntityManager>('em').fork()
  const slot = await em.findOne(DutySlot, { id: slotId, ...caller.scope, deletedAt: null })
  if (!slot) return dutiesErrors.throw('duties_slot_not_found')
  const write = { ...caller, on, userId: ctx.auth?.sub ?? null, now }
  const target = await targetOfSlot(ctx, write, slot, em, 'duties_slot_not_found')
  if (!target.manage) return dutiesErrors.throw('duties_slot_not_found')
  if (!slotOpen(slot, target.status, now)) return dutiesErrors.throw('duties_slot_closed')
  const circle = await target.audience(slot.audience)
  const onSlot = await peopleOnSlot(em, caller.scope, slot.id)
  const ids = [...circle.eligible].filter((personId) => !onSlot.has(personId))
  const persons = await findPersons(ctx.container, caller.scope, ids, em)
  const busy =
    ids.length === 0
      ? []
      : await em.find(
          DutySignup,
          {
            ...caller.scope,
            personId: { $in: ids },
            active: true,
            deletedAt: null,
            slotId: { $ne: slot.id },
            slotStartsAt: { $lt: slot.endsAt },
            slotEndsAt: { $gt: slot.startsAt },
          },
          { fields: ['id', 'personId'] },
        )
  const overlapping = new Set(busy.map((row) => row.personId))
  const needle = query.q ? folded(query.q.trim()) : ''
  const sortKey = (personId: string) => {
    const person = persons.get(personId)
    return `${person?.lastName ?? ''} ${person?.firstName ?? ''}`
  }
  const items: Candidate[] = ids
    .filter((personId) => persons.has(personId))
    .sort((a, b) => sortKey(a).localeCompare(sortKey(b), 'pl') || a.localeCompare(b))
    .map((personId) => {
      const person = persons.get(personId)
      return {
        personId,
        fullName: fullName(person?.firstName ?? '', person?.lastName ?? ''),
        overlap: overlapping.has(personId),
      }
    })
    .filter((candidate) => needle.length === 0 || folded(candidate.fullName).includes(needle))
  return pageOf(items, query.page, query.pageSize)
}

export type ExpiredAssignments = {
  signups: DutySignup[]
  notices: DutyNotice[]
  events: Array<{ id: 'duties.signup.expired'; payload: Record<string, unknown> }>
}

/**
 * Ends every assignment past its deadline (or its slot's start) as `expired` under the slot's row lock, frees the place
 * and tells the assigner. Idempotent: an assignment already answered or ended is left alone.
 */
export async function expireAssignments(em: EntityManager, scope: DutiesScope, now: Date): Promise<ExpiredAssignments> {
  const due = await em.find(
    DutySignup,
    {
      ...scope,
      status: 'proposed',
      active: true,
      deletedAt: null,
      $or: [{ expiresAt: { $lte: now } }, { slotStartsAt: { $lte: now } }],
    },
    { fields: ['id', 'slotId'], orderBy: { slotId: 'asc', id: 'asc' } },
  )
  const result: ExpiredAssignments = { signups: [], notices: [], events: [] }
  for (const slotId of [...new Set(due.map((row) => row.slotId))]) {
    // The slot first, then its sign-ups, as every other write locks them.
    const slot = await em.findOne(
      DutySlot,
      { id: slotId, ...scope, deletedAt: null },
      { lockMode: LockMode.PESSIMISTIC_WRITE },
    )
    if (!slot) continue
    const signups = await em.find(
      DutySignup,
      { ...scope, id: { $in: due.filter((row) => row.slotId === slotId).map((row) => row.id) }, deletedAt: null },
      { lockMode: LockMode.PESSIMISTIC_WRITE, refresh: true, orderBy: { id: 'asc' } },
    )
    let freed = 0
    for (const signup of signups) {
      const next = transition(signup.status, 'expire')
      if (!next || !assignmentExpired({ expiresAt: signup.expiresAt ?? null, slotStartsAt: slot.startsAt }, now)) {
        continue
      }
      endSignup(signup, next, now, null)
      freed += 1
      result.signups.push(signup)
      result.events.push({
        id: 'duties.signup.expired',
        payload: { id: signup.id, slotId: signup.slotId, status: signup.status },
      })
      if (signup.assignedByPersonId) {
        result.notices.push({
          kind: 'expired',
          recipients: [signup.assignedByPersonId],
          sourceId: signup.id,
          version: signup.expiresAt ?? now,
          slot: slotRef(slot),
        })
      }
    }
    if (freed > 0) {
      await em.flush()
      await adjustTaken(em, scope, slot.id, -freed)
    }
  }
  return result
}
