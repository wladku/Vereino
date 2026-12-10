// `pilotRegisterUsage.people` (operator usage statistics spec *Metric catalogue*, DD-US02, DD-US05; #1400): the
// sign-in counts of one club, measured at the run, read in the club's own scope for `pilot_register`'s daily usage
// step (resolved there with `hasRegistration`). The holders of each role on the club day: `club_admin` grants
// (`roleHolderIdsOn`), `coach` / `assistant` and `participant` memberships through the optional `groups.directory`
// (absent: those roles are absent), guardians of at least one person; their users (`people_persons.user_id`) and the
// last sign-in of each active account through the foundation's account helper (`users.last_login_at`). Only the
// integers of `lib/usage-signins.ts` leave `people`: no id, no name. Rolling metrics only: a catch-up or backfill day
// (`rolling: false`) gets nothing from here.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { CalendarDate, PilotRegisterUsageContributor, UsageClubScope } from '@vereino/core'
import { activeAccountSignIns } from '@/modules/foundation'
import { Guardianship, Person } from '../data/entities'
import { signInCounts } from '../lib/usage-signins'
import { roleHolderIdsOn } from './person-directory'

export const PEOPLE_PILOT_REGISTER_USAGE = 'pilotRegisterUsage.people' as const

/** The part of `groups.directory` this reads (`groups/services/group-directory.ts`); optional. */
const GROUPS_DIRECTORY = 'groups.directory'
type GroupRoles = {
  leaderIdsOn(scope: UsageClubScope, date: CalendarDate, em?: EntityManager): Promise<string[]>
  participantIdsOn(scope: UsageClubScope, date: CalendarDate, em?: EntityManager): Promise<string[]>
}

async function guardianIdsOn(em: EntityManager, scope: UsageClubScope, date: CalendarDate): Promise<string[]> {
  const rows = await em.find(
    Guardianship,
    {
      tenantId: scope.tenantId,
      organizationId: scope.organizationId,
      deletedAt: null,
      validFrom: { $lte: date },
      $or: [{ validTo: null }, { validTo: { $gte: date } }],
    },
    { fields: ['id', 'guardianPersonId'] },
  )
  return [...new Set(rows.map((row) => row.guardianPersonId))]
}

export function createPeopleUsage(container: AwilixContainer): PilotRegisterUsageContributor<EntityManager> {
  return {
    async count(em, scope, request) {
      if (!request.rolling) return {}
      const club = { tenantId: scope.tenantId, organizationId: scope.organizationId }
      const groups = container.hasRegistration(GROUPS_DIRECTORY)
        ? container.resolve<GroupRoles>(GROUPS_DIRECTORY)
        : null
      const [admins, coaches, participants, guardians, persons] = await Promise.all([
        roleHolderIdsOn(em, club, 'club_admin', request.day),
        groups ? groups.leaderIdsOn(club, request.day, em) : Promise.resolve(null),
        groups ? groups.participantIdsOn(club, request.day, em) : Promise.resolve(null),
        guardianIdsOn(em, club, request.day),
        em.find(Person, { ...club, deletedAt: null, userId: { $ne: null } }, { fields: ['id', 'userId'] }),
      ])
      const userOf = new Map(persons.flatMap((person) => (person.userId ? [[person.id, person.userId] as const] : [])))
      const signIns = await activeAccountSignIns(em, club, [...userOf.values()])
      return signInCounts({
        holders: { club_admin: admins, coach: coaches, guardian: guardians, participant: participants },
        persons: persons.map((person) => person.id),
        userOf,
        signIns,
        measuredAt: request.measuredAt,
        day: request.day,
        timeZone: request.timeZone,
      })
    },
  }
}
