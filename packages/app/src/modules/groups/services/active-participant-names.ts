// `groups.activeParticipantNames` (#1860, D-067 PC-7): a names-only read for any module that resolves it with
// `hasRegistration` — per requested group, the first name and surname of each distinct person with a `participant`
// membership active on a date (`lib/participant-counts.ts`), sorted by surname. Reads in the scope the caller passes,
// which must be its trusted scope; a group of another club, or a deleted one, has an empty list. Only the two name
// fields leave `groups`: no person id, no contact, no birth date.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { isCalendarDate, type CalendarDate } from '@vereino/core'
import { participantNamesByGroup, type ParticipantName } from '../lib/participant-counts'
import { loadActiveParticipantIds, type ActiveParticipantCountsScope } from './active-participant-counts'
import { findPersons } from './directory'

/** The DI token a consumer resolves. */
export const GROUPS_ACTIVE_PARTICIPANT_NAMES = 'groups.activeParticipantNames'

export type { ParticipantName }

export type ActiveParticipantNames = {
  /** Every requested group id once, with the names of its active participants on `onDate` (`YYYY-MM-DD`). */
  activeParticipantNames(
    scope: ActiveParticipantCountsScope,
    groupIds: readonly string[],
    onDate: CalendarDate,
  ): Promise<Record<string, ParticipantName[]>>
}

export function createActiveParticipantNames(
  getEm: () => EntityManager,
  container: AwilixContainer,
): ActiveParticipantNames {
  return {
    async activeParticipantNames(scope, groupIds, onDate) {
      if (!isCalendarDate(onDate)) throw new Error('[internal] groups.activeParticipantNames needs a YYYY-MM-DD date')
      const trusted = { tenantId: scope.tenantId, organizationId: scope.organizationId }
      const em = getEm().fork()
      const people = await loadActiveParticipantIds(em, trusted, groupIds, onDate)
      const personIds = [...new Set([...people.values()].flatMap((ids) => [...ids]))]
      const directory = await findPersons(container, trusted, personIds, em)
      return participantNamesByGroup(people, directory)
    },
  }
}
