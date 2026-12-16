// `groups.personSections` (section vocabulary spec REQ-SV04, *Reuse and Ownership Map*; #1680): the sections of the
// groups in which given persons hold a role on the club day. `club_core` owns the contract
// (`club_core/services/vocabulary.ts`) and resolves it with `hasRegistration`; `groups` registers it in `di.ts`, so the
// dependency stays `groups` → `club_core`. A membership counts when it is live and active on the club day and its
// group is live and active (the rule of `GET /api/groups/member-groups`). Reads in the scope the caller passes, which
// must be its trusted scope; returns section ids only.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type {
  PersonSectionsContract,
  PersonSectionsRole,
} from '../../club_core/services/vocabulary'
import { Group, GroupMembership } from '../data/entities'
import { COACHING_ROLES, type MembershipRole } from '../lib/groups-rules'
import { memberGroupRows } from '../lib/member-groups'
import { clubToday } from './club-clock'

/** The token `club_core` reads (`GROUPS_PERSON_SECTIONS` in `club_core/services/vocabulary.ts`). */
export const GROUPS_PERSON_SECTIONS = 'groups.personSections'

const ROLES_OF: Record<PersonSectionsRole, readonly MembershipRole[] | null> = {
  coach: COACHING_ROLES,
  participant: ['participant'],
  any: null,
}

export function createPersonSections(getEm: () => EntityManager, container: AwilixContainer): PersonSectionsContract {
  return {
    async personSections(scope, personIds, role) {
      if (personIds.length === 0) return []
      const trusted = { tenantId: scope.tenantId, organizationId: scope.organizationId }
      const em = getEm().fork()
      const roles = ROLES_OF[role]
      const memberships = await em.find(
        GroupMembership,
        {
          ...trusted,
          personId: { $in: [...new Set(personIds)] },
          deletedAt: null,
          ...(roles ? { role: { $in: [...roles] } } : {}),
        },
        { fields: ['id', 'groupId', 'personId', 'role', 'validFrom', 'validTo'] },
      )
      if (memberships.length === 0) return []
      const groups = await em.find(
        Group,
        { id: { $in: [...new Set(memberships.map((row) => row.groupId))] }, ...trusted, deletedAt: null },
        { fields: ['id', 'name', 'kind', 'sectionId', 'isActive'] },
      )
      const rows = memberGroupRows(
        memberships.map((row) => ({
          personId: row.personId,
          groupId: row.groupId,
          role: row.role,
          validFrom: row.validFrom,
          validTo: row.validTo ?? null,
        })),
        new Map(groups.map((group) => [group.id, group])),
        new Map(),
        await clubToday(container, trusted, new Date(), em),
      )
      return [...new Set(rows.map((row) => row.sectionId))]
    },
  }
}
