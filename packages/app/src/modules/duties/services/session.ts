// The duties facts of one session (volunteer duty spec VD-D03, REQ-VD03, vocabulary *Eligible*, *Staff of the session*,
// *Coordinator*; #1126): the session, the club's switch, cut-off and zone, and the audiences composed from the rosters
// of the session date and the active guardians of the minors. Read per request, never stored.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { grantContaining, isAdultOn, type CalendarDate, type GrantKind, type Scope } from '@vereino/core'
import { dutiesErrors } from '../api/errors'
import { DutySettings } from '../data/entities'
import { composeAudience, type AudienceCircle } from '../lib/eligibility'
import { DEFAULT_CUTOFF_HOURS, type Audience } from '../lib/rules'
import {
  activeGuardians,
  clubDate,
  clubTimeZone,
  findPersons,
  groupsOfSection,
  rosterOn,
  sessionFacts,
  type DutiesScope,
  type OccurrenceFact,
} from './directory'

export type DutiesSettingsValues = { enabled: boolean; withdrawCutoffHours: number; updatedAt: Date | null }

/** The club's duties settings; no row = off with the default cut-off (VD-D02). */
export async function readSettings(em: EntityManager, scope: DutiesScope): Promise<DutiesSettingsValues> {
  const row = await em.findOne(DutySettings, { ...scope, deletedAt: null })
  return {
    enabled: row?.enabled ?? false,
    withdrawCutoffHours: row?.withdrawCutoffHours ?? DEFAULT_CUTOFF_HOURS,
    updatedAt: row?.updatedAt ?? null,
  }
}

/** The club's duties settings read on a fork of the request's EntityManager (the routes' read). */
export function readClubSettings(container: AwilixContainer, scope: DutiesScope): Promise<DutiesSettingsValues> {
  return readSettings(container.resolve<EntityManager>('em').fork(), scope)
}

export type DutiesOn = { cutoffHours: number; timeZone: string }

/** 404 `duties_disabled` while the club has duties off (REQ-VD01); the cut-off and the zone otherwise. */
export async function assertDutiesOn(
  container: AwilixContainer,
  scope: DutiesScope,
  em?: EntityManager,
): Promise<DutiesOn> {
  const reader = em ?? container.resolve<EntityManager>('em').fork()
  const settings = await readSettings(reader, scope)
  if (!settings.enabled) return dutiesErrors.throw('duties_disabled')
  return { cutoffHours: settings.withdrawCutoffHours, timeZone: await clubTimeZone(container, scope, em) }
}

/** A person is a minor on `date` when their birth date says so; an unknown birth date counts as an adult. */
export function isMinorOn(birthDate: string | null | undefined, date: CalendarDate): boolean {
  return Boolean(birthDate) && !isAdultOn(birthDate as string, date)
}

export type SessionContext = {
  session: OccurrenceFact
  timeZone: string
  cutoffHours: number
  today: CalendarDate
  /** The coaches and assistants of the session's group on its date and the assigned coach. */
  rosterStaff: ReadonlySet<string>
  audience(kind: Audience): Promise<AudienceCircle>
}

async function circleOfGroups(
  container: AwilixContainer,
  scope: DutiesScope,
  groupIds: readonly string[],
  date: CalendarDate,
  em?: EntityManager,
): Promise<AudienceCircle> {
  const participantIds = new Set<string>()
  for (const groupId of groupIds) {
    for (const entry of await rosterOn(container, scope, groupId, date, em)) {
      if (entry.role === 'participant') participantIds.add(entry.personId)
    }
  }
  const persons = await findPersons(container, scope, [...participantIds], em)
  const participants = [...participantIds]
    .filter((id) => persons.has(id))
    .map((id) => ({ personId: id, adult: !isMinorOn(persons.get(id)?.birthDate, date) }))
  const minors = participants.filter((entry) => !entry.adult).map((entry) => entry.personId)
  const guardiansOf = await activeGuardians(container, scope, minors, date, em)
  return composeAudience({ participants, guardiansOf })
}

/** The session with its staff and lazily composed audiences; null for an unknown session (or one of another club). */
export async function loadSession(
  container: AwilixContainer,
  scope: DutiesScope,
  occurrenceId: string,
  on: DutiesOn,
  em?: EntityManager,
  now: Date = new Date(),
): Promise<SessionContext | null> {
  const session = (await sessionFacts(container, scope, [occurrenceId], em)).get(occurrenceId)
  if (!session) return null
  const roster = await rosterOn(container, scope, session.groupId, session.occurrenceDate, em)
  const rosterStaff = new Set(
    roster.filter((entry) => entry.role === 'coach' || entry.role === 'assistant').map((entry) => entry.personId),
  )
  if (session.coachPersonId) rosterStaff.add(session.coachPersonId)
  const memo = new Map<Audience, Promise<AudienceCircle>>()
  const audience = (kind: Audience): Promise<AudienceCircle> => {
    const cached = memo.get(kind)
    if (cached) return cached
    const built =
      kind === 'group'
        ? circleOfGroups(container, scope, [session.groupId], session.occurrenceDate, em)
        : groupsOfSection(container, scope, session.sectionId, em).then((groups) =>
            circleOfGroups(
              container,
              scope,
              groups.map((group) => group.id),
              session.occurrenceDate,
              em,
            ),
          )
    memo.set(kind, built)
    return built
  }
  return {
    session,
    timeZone: on.timeZone,
    cutoffHours: on.cutoffHours,
    today: clubDate(now, on.timeZone),
    rosterStaff,
    audience,
  }
}

const MANAGE_KINDS: readonly GrantKind[] = ['coach', 'coordinator', 'club_admin']
const COORDINATE_KINDS: readonly GrantKind[] = ['coordinator', 'club_admin']

function sessionTarget(scope: DutiesScope, session: Pick<OccurrenceFact, 'id' | 'groupId' | 'sectionId'>) {
  return {
    id: session.id,
    tenantId: scope.tenantId,
    organizationId: scope.organizationId,
    groupId: session.groupId,
    occurrenceId: session.id,
    sectionId: session.sectionId,
  }
}

/**
 * Staff of the session (vocabulary *Staff of the session*): a coach grant of its group or the session, a coordinator
 * grant of its section, the club administrator, or a coach or assistant on the group's roster that day or the assigned
 * coach. They manage its slots (with `duties.manage`) and see full names.
 */
export function isSessionStaff(
  grants: Scope,
  scope: DutiesScope,
  context: Pick<SessionContext, 'session' | 'rosterStaff'>,
  personId: string | null,
): boolean {
  if (managesByGrant(grants, scope, context.session)) return true
  return personId !== null && context.rosterStaff.has(personId)
}

/**
 * A coach grant of the session's group or the session, a coordinator grant of its section, or the club administrator:
 * the staff check of the lists across sessions (the unfilled view, the row badge; phase 3, #1128), read from the slot's
 * snapshots without loading each session's roster.
 */
export function managesByGrant(
  grants: Scope,
  scope: DutiesScope,
  session: Pick<OccurrenceFact, 'id' | 'groupId' | 'sectionId'>,
): boolean {
  return grantContaining(grants, MANAGE_KINDS, sessionTarget(scope, session)) !== null
}

/** Vocabulary *Coordinator*: a coordinator grant of the section, or the club administrator. */
export function isSectionCoordinator(
  grants: Scope,
  scope: DutiesScope,
  session: Pick<OccurrenceFact, 'id' | 'groupId' | 'sectionId'>,
): boolean {
  return grantContaining(grants, COORDINATE_KINDS, sessionTarget(scope, session)) !== null
}
