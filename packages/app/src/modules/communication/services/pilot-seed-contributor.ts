// `club_core.pilotSeed.communication` (pilot club seed spec PL-REQ-11, PL-D04, PL-D05, Q-PL04, Q-PL08, Q-PL09; #968):
// the threads of a pilot club. `communication.threads.create` and `.reply` always enqueue the e-mail of every message
// and need a signed-in author, so the step writes the threads through the module's own entities, never by a route,
// with no dispatch, no event and no notification: nobody is told (Q-PL09). Each thread is written with its messages
// (the opening one and the follow-ups, all by the test coach, dated in the days before the anchor), its participants
// as the audience of the thread would make them — the group's children, their guardians and its coaches; for the
// club-wide announcement every child, guardian and coach — and the test coach's read marker. Ids of other modules'
// records (section, groups, persons) come from the ledger only.
// `seed-pilot --refresh` (pilot club refresh spec PF-REQ-09, #1608, phase 2) writes the same way: step
// `communication.refresh_messages` adds the plan's thread for each found group without one from the last 7 days, with
// the participants the plan computed from the facts; ids come from the facts and the plan.
import { randomUUID } from 'node:crypto'
import type { EntityManager } from '@mikro-orm/postgresql'
import { calendarDateInZone, normalizeLocalTime, zonedInstant } from '@vereino/core'
import type {
  PilotPlan,
  PilotPlanThread,
  PilotRefreshContext,
  PilotRefreshFacts,
  PilotSeedContributor,
  PilotSeedLedger,
  PilotSeedScope,
} from '@/modules/foundation'
import { Thread, ThreadMessage } from '../data/entities'
import { insertParticipants, upsertReadMarker } from '../data/queries'
import type { ParticipantReason } from '../lib/thread-rules'
import { clubFacts } from './directory'

const MODULE = 'communication'
const AUTHOR_KEY = 'person:test_coach'
/** The test coach writes as a coach, also the club-wide announcement (Q-PL08). */
const ACTING_ROLE = 'coach'

/** The participants of a thread of `groupKey` (every group for null), as person keys with their reasons. */
export function threadParticipantKeys(plan: PilotPlan, groupKey: string | null): Map<string, ParticipantReason[]> {
  const rows = new Map<string, Set<ParticipantReason>>()
  const add = (personKey: string, reason: ParticipantReason) =>
    rows.set(personKey, (rows.get(personKey) ?? new Set()).add(reason))
  add(AUTHOR_KEY, 'author')
  const inScope = (key: string | null) => groupKey === null || key === groupKey
  for (const membership of plan.memberships) {
    if (!inScope(membership.groupKey)) continue
    // The author is no recipient of their own thread.
    if (membership.personKey === AUTHOR_KEY) continue
    add(membership.personKey, membership.role === 'coach' ? 'coach' : 'participant')
    if (membership.role !== 'member') continue
    for (const guardianship of plan.guardianships) {
      if (guardianship.childKey === membership.personKey) add(guardianship.guardianKey, 'guardian')
    }
  }
  return new Map([...rows].map(([key, reasons]) => [key, [...reasons].sort()]))
}

/**
 * Writes one thread with its messages (all by `authorPersonId`, acting as a coach, to everyone), its participants and
 * the author's read marker: no dispatch, no event.
 */
async function insertThread(
  em: EntityManager,
  scope: PilotSeedScope,
  entry: {
    groupId: string | null
    sectionId: string | null
    subject: string
    authorPersonId: string
    messages: { body: string; at: Date }[]
    participants: { personId: string; reasons: readonly string[] }[]
  },
): Promise<string> {
  const { authorPersonId, groupId } = entry
  const firstAt = entry.messages[0].at
  const lastAt = entry.messages[entry.messages.length - 1].at
  const thread = em.create(Thread, {
    id: randomUUID(),
    ...scope,
    scopeType: groupId ? 'group' : 'club',
    scopeId: groupId,
    sectionId: entry.sectionId,
    groupId,
    subject: entry.subject,
    authorPersonId,
    lastMessageAt: lastAt,
    createdAt: firstAt,
    updatedAt: lastAt,
  })
  em.persist(thread)
  for (const message of entry.messages) {
    em.persist(
      em.create(ThreadMessage, {
        id: randomUUID(),
        ...scope,
        threadId: thread.id,
        kind: 'message',
        authorPersonId,
        actingRole: ACTING_ROLE,
        audience: 'all',
        body: message.body,
        dispatchId: null,
        recipientCount: 0,
        createdAt: message.at,
      }),
    )
  }
  await em.flush()
  await insertParticipants(em, scope, thread.id, entry.participants)
  // The author has read their own thread.
  await upsertReadMarker(em, scope, thread.id, authorPersonId, lastAt)
  return thread.id
}

function writeThread(
  em: EntityManager,
  scope: PilotSeedScope,
  plan: PilotPlan,
  ledger: PilotSeedLedger,
  timeZone: string,
  entry: PilotPlanThread,
): Promise<string> {
  const groupId = entry.groupKey ? ledger.requireId(entry.groupKey) : null
  return insertThread(em, scope, {
    groupId,
    sectionId: groupId ? ledger.requireId(plan.section.key) : null,
    subject: entry.subject,
    authorPersonId: ledger.requireId(AUTHOR_KEY),
    messages: entry.messages.map((message) => ({
      body: message.body,
      at: zonedInstant(message.date, normalizeLocalTime(message.time), timeZone),
    })),
    participants: [...threadParticipantKeys(plan, entry.groupKey)].map(([key, reasons]) => ({
      personId: ledger.requireId(key),
      reasons,
    })),
  })
}

/**
 * Refresh facts (pilot club refresh spec PF-REQ-09, *Proposed Solution* 4.9; #1608, phase 2): the club-zone date of
 * each found group's newest live group thread (the module's own table; the group ids come from the groups facts).
 */
async function refreshFacts(ctx: PilotRefreshContext, facts: PilotRefreshFacts): Promise<void> {
  const groupIds = facts.groups.map((group) => group.id)
  if (groupIds.length === 0) return
  const em = ctx.container.resolve<EntityManager>('em').fork()
  const threads = await em.find(
    Thread,
    { ...ctx.scope, scopeType: 'group', groupId: { $in: groupIds }, deletedAt: null },
    { fields: ['id', 'groupId', 'createdAt'] },
  )
  const lastOf: Record<string, string> = {}
  for (const thread of threads) {
    const date = calendarDateInZone(thread.createdAt, facts.timeZone)
    const groupId = thread.groupId as string
    if (!lastOf[groupId] || lastOf[groupId] < date) lastOf[groupId] = date
  }
  facts.lastThreadDateOf = lastOf
}

export const communicationPilotSeedContributor: PilotSeedContributor = {
  module: MODULE,
  refreshFacts,
  refreshSteps: [
    {
      // One thread by the test coach for each found group without a thread from the last 7 days; nobody is told.
      name: 'communication.refresh_messages',
      async apply(em, { scope }, plan, ledger) {
        for (const entry of plan.threads) {
          await ledger.ensure(em, { key: entry.key, module: MODULE, entity: 'Thread' }, () =>
            insertThread(em, scope, {
              groupId: entry.groupId,
              sectionId: entry.sectionId,
              subject: entry.subject,
              authorPersonId: entry.authorPersonId,
              messages: [{ body: entry.body, at: new Date(entry.at) }],
              participants: entry.participants,
            }),
          )
        }
      },
    },
  ],
  steps: [
    {
      name: 'communication.messages',
      async apply(em, ctx, plan, ledger) {
        const { timeZone } = await clubFacts(ctx.container, ctx.scope, em)
        for (const entry of [plan.messages.announcement, ...plan.messages.threads]) {
          await ledger.ensure(em, { key: entry.key, module: MODULE, entity: 'Thread' }, () =>
            writeThread(em, ctx.scope, plan, ledger, timeZone, entry),
          )
        }
      },
    },
  ],
}
