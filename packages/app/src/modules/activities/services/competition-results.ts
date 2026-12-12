// The read of a competition session's participant results (any-discipline spec REQ-AD09, Q-AD07, *Security*; #1503):
// the session's staff — the grants that record them (`CHECK_OFF_KINDS`: the assigned coach, a coach of the group, the
// coordinator of the section, the club administrator) — read every result; any other reader reads only their own result
// and their wards' (the `self` and `guardian` grants), never another child's, so nothing can be compared or ranked. A
// session of another club, or one where the reader has neither a staff grant nor a person on the session's list or
// among its results, answers like an unknown id (null → 404, D-034). Results are never public.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import type { GrantKind } from '@vereino/core'
import { assertInScope, scopeContract } from '@/modules/foundation'
import { Attendance, Occurrence } from '../data/entities'
import { liveResults } from '../data/queries'
import { visibleToMember } from '../lib/competition-results'
import { CHECK_OFF_KINDS, checkOffTarget, listedPersonIds } from '../commands/check-off'
import { findPersons, type ActivitiesScope } from './directory'

export type CompetitionResultView = {
  personId: string
  personName: string | null
  place: number | null
  value: string | null
  updatedAt: string
}

export type CompetitionResultsRead = {
  /** `staff`: every result; `member`: the reader's own and the wards' results only. */
  readAs: 'staff' | 'member'
  /** The session version (the lock token of a save). */
  occurrenceUpdatedAt: string
  items: CompetitionResultView[]
}

function idsOf(grants: Awaited<ReturnType<typeof scopeContract.resolve>>, kind: GrantKind): string[] {
  return grants.filter((grant) => grant.kind === kind).flatMap((grant) => [...(grant.ids ?? [])])
}

async function staffRead(grants: Awaited<ReturnType<typeof scopeContract.resolve>>, occurrence: Occurrence) {
  try {
    await assertInScope(grants, CHECK_OFF_KINDS, checkOffTarget(occurrence))
    return true
  } catch {
    return false
  }
}

export async function readCompetitionResults(
  ctx: CommandRuntimeContext,
  scope: ActivitiesScope,
  id: string,
): Promise<CompetitionResultsRead | null> {
  const em = ctx.container.resolve<EntityManager>('em').fork()
  const occurrence = await em.findOne(Occurrence, { id, ...scope, deletedAt: null })
  if (!occurrence) return null
  const grants = await scopeContract.resolve(ctx)
  const rows = await liveResults(em, occurrence)
  let readAs: CompetitionResultsRead['readAs'] = 'staff'
  let visible = rows
  if (!(await staffRead(grants, occurrence))) {
    readAs = 'member'
    const own = [...new Set([...idsOf(grants, 'self'), ...idsOf(grants, 'guardian')])]
    if (own.length === 0) return null
    const attendances = await em.find(Attendance, { ...scope, occurrenceId: occurrence.id, deletedAt: null })
    const { listed } = await listedPersonIds(ctx, em, occurrence, attendances)
    const concerned = own.some((personId) => listed.has(personId) || rows.some((row) => row.personId === personId))
    if (!concerned) return null
    visible = visibleToMember(rows, own)
  }
  const persons = await findPersons(
    ctx.container,
    scope,
    visible.map((row) => row.personId),
    em,
  )
  return {
    readAs,
    occurrenceUpdatedAt: occurrence.updatedAt.toISOString(),
    items: visible.map((row) => {
      const person = persons.get(row.personId)
      return {
        personId: row.personId,
        personName: person ? `${person.firstName} ${person.lastName}`.trim() : null,
        place: row.place ?? null,
        value: row.value ?? null,
        updatedAt: row.updatedAt.toISOString(),
      }
    }),
  }
}
