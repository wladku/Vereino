// `clubMilestones.people` (#1950): the administrator, coach and family milestones of a club's first steps, read in the
// club's own scope with soft-deleted and anonymised rows included. `people` reads its own rows (role assignments,
// persons, invitation links, imports, guardianships); the coach or assistant group memberships come through the
// optional `groups.directory` (`leaderMembershipStarts`), the seam `usage-contributor.ts` uses: `people` never queries
// `groups_memberships`. Without `groups` a coach period is a `coach` role assignment only. The traces of the
// grantees' accounts come from `data/queries.ts` (`userTracesSince`). Only instants leave; the rules are in
// `lib/milestones.ts`.
//
// `signInMilestones` names the sign-in milestones a sign-in of a club user reaches today: the user's person (live, in
// the club) holds the club administrator grant, or a coach period, on the club's today.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { asksFor, type ClubMilestoneKey, type ClubMilestonesContributor, type UsageClubScope } from '@vereino/core'
import type { GroupDirectory } from '../../groups/services/group-directory'
import { Guardianship, InvitationLink, Person, PersonImport, RoleAssignment } from '../data/entities'
import { userTracesSince } from '../data/queries'
import {
  peopleMilestones,
  roleStart,
  signInMilestoneKeys,
  type RolePeriodEvidence,
  type UserTraceEvidence,
} from '../lib/milestones'
import { clubSettings, clubToday } from './club-clock'
import { roleHolderIdsOn } from './person-directory'

const GROUPS_DIRECTORY = 'groups.directory'

const COACH_KEYS: ClubMilestoneKey[] = ['first_coach_invited', 'first_coach_signin']

function groupDirectory(container: AwilixContainer): GroupDirectory | null {
  return container.hasRegistration(GROUPS_DIRECTORY) ? container.resolve<GroupDirectory>(GROUPS_DIRECTORY) : null
}

function periodOf(
  row: Pick<RoleAssignment, 'tenantId' | 'organizationId' | 'personId' | 'validFrom' | 'createdAt'>,
): RolePeriodEvidence {
  return {
    tenantId: row.tenantId,
    organizationId: row.organizationId,
    personId: row.personId,
    validFrom: row.validFrom as RolePeriodEvidence['validFrom'],
    createdAt: row.createdAt,
  }
}

async function rolePeriods(em: EntityManager, scope: UsageClubScope, role: 'club_admin' | 'coach') {
  const rows = await em.find(
    RoleAssignment,
    { tenantId: scope.tenantId, organizationId: scope.organizationId, role },
    { fields: ['id', 'tenantId', 'organizationId', 'personId', 'validFrom', 'createdAt'] },
  )
  return rows.map(periodOf)
}

export function createPeopleMilestonesContributor(
  container: AwilixContainer,
): ClubMilestonesContributor<EntityManager> {
  return {
    async earliest(em, scope, keys) {
      const clubScope = { tenantId: scope.tenantId, organizationId: scope.organizationId }
      const wantsAdmin = asksFor(keys, 'first_admin_signin')
      const wantsCoach = asksFor(keys, ...COACH_KEYS)
      const wantsFamily = asksFor(keys, 'first_family')
      if (!wantsAdmin && !wantsCoach && !wantsFamily) return {}
      const groups = groupDirectory(container)
      const [adminGrants, coachAssignments, memberships] = await Promise.all([
        wantsAdmin ? rolePeriods(em, clubScope, 'club_admin') : Promise.resolve([]),
        wantsCoach ? rolePeriods(em, clubScope, 'coach') : Promise.resolve([]),
        wantsCoach && groups ? groups.leaderMembershipStarts(clubScope, em) : Promise.resolve([]),
      ])
      const coachPeriods: RolePeriodEvidence[] = [...coachAssignments, ...memberships]
      const [invitationLinks, imports, guardianships] = await Promise.all([
        wantsCoach || wantsFamily
          ? em.find(InvitationLink, clubScope, {
              fields: ['id', 'tenantId', 'organizationId', 'personId', 'createdAt'],
            })
          : Promise.resolve([]),
        wantsFamily
          ? em.find(
              PersonImport,
              { ...clubScope, status: 'committed', committedAt: { $ne: null } },
              {
                fields: ['id', 'tenantId', 'organizationId', 'committedAt'],
                orderBy: { committedAt: 'asc' },
                limit: 1,
              },
            )
          : Promise.resolve([]),
        wantsFamily
          ? em.find(Guardianship, clubScope, {
              fields: ['id', 'tenantId', 'organizationId', 'guardianPersonId', 'createdAt'],
            })
          : Promise.resolve([]),
      ])
      const signInPeriods = [
        ...(wantsAdmin ? adminGrants : []),
        ...(asksFor(keys, 'first_coach_signin') ? coachPeriods : []),
      ]
      const persons = signInPeriods.length
        ? await em.find(
            Person,
            { ...clubScope, id: { $in: [...new Set(signInPeriods.map((period) => period.personId))] } },
            { fields: ['id', 'tenantId', 'organizationId', 'userId'] },
          )
        : []
      const { timezone } = signInPeriods.length ? await clubSettings(container, clubScope, em) : { timezone: 'UTC' }
      const userOf = new Map(persons.flatMap((person) => (person.userId ? [[person.id, person.userId] as const] : [])))
      const starts = signInPeriods.flatMap((period) => {
        const userId = userOf.get(period.personId)
        return userId ? [{ userId, since: roleStart(period, timezone) }] : []
      })
      const traces: UserTraceEvidence[] = (await userTracesSince(em, clubScope, starts)).flatMap((row) => [
        {
          tenantId: row.tenantId,
          organizationId: row.organizationId,
          userId: row.userId,
          kind: 'activity' as const,
          at: row.activityAt,
        },
        {
          tenantId: row.tenantId,
          organizationId: row.organizationId,
          userId: row.userId,
          kind: 'last_login' as const,
          at: row.lastLoginAt,
        },
      ])
      return peopleMilestones(
        {
          timeZone: timezone,
          adminGrants,
          coachPeriods,
          persons: persons.map((person) => ({
            tenantId: person.tenantId,
            organizationId: person.organizationId,
            personId: person.id,
            userId: person.userId ?? null,
          })),
          traces,
          invitationLinks: invitationLinks.map((link) => ({
            tenantId: link.tenantId,
            organizationId: link.organizationId,
            personId: link.personId,
            createdAt: link.createdAt,
          })),
          imports: imports.map((row) => ({
            tenantId: row.tenantId,
            organizationId: row.organizationId,
            committedAt: row.committedAt ?? null,
          })),
          guardianships: guardianships.map((row) => ({
            tenantId: row.tenantId,
            organizationId: row.organizationId,
            guardianPersonId: row.guardianPersonId,
            createdAt: row.createdAt,
          })),
        },
        clubScope,
        keys,
      )
    },

    async signInMilestones(em, scope, userId) {
      const clubScope = { tenantId: scope.tenantId, organizationId: scope.organizationId }
      const person = await em.findOne(Person, { ...clubScope, userId, deletedAt: null }, { fields: ['id'] })
      if (!person) return []
      const today = await clubToday(container, clubScope, new Date(), em)
      const groups = groupDirectory(container)
      const [admins, coaches, leaders] = await Promise.all([
        roleHolderIdsOn(em, clubScope, 'club_admin', today),
        roleHolderIdsOn(em, clubScope, 'coach', today),
        groups ? groups.leaderIdsOn(clubScope, today, em) : Promise.resolve([]),
      ])
      return signInMilestoneKeys({
        clubAdmin: admins.includes(person.id),
        coach: coaches.includes(person.id) || leaders.includes(person.id),
      })
    },
  }
}
