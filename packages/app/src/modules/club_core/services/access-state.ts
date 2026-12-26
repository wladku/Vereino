// `clubCore.accessState` (club access state spec *Proposed Solution* 3, REQ-AS02, REQ-AS05; Q-AS02 approved by the owner
// on #1529, 2026-12-13): the public read of a club's access state. Every read is in the caller's own club scope (the
// session's trusted scope, or a club a caller has already narrowed to); none needs a system-scope exception. A club
// without a row has no state: nothing is shown and nothing is restricted.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { scopeContract } from '@/modules/foundation'
import { ClubAccessState } from '../data/entities'
import {
  DEFAULT_RESTRICTION_CAUSE,
  RESTRICTION_STAGES,
  accessStateView,
  clubTodayIn,
  restrictionSwitchOn,
  restrictionsActive as restrictionsActiveIn,
  stageRestricts,
  storedRestrictionCause,
  type AccessStatus,
  type ClubAccessStateView,
  type RestrictionCause,
  type RestrictionStage,
  type StoredAccessState,
} from '../lib/access-state'
import type { ClubCoreSettingsService } from './settings'

type Env = Readonly<Record<string, string | undefined>>

export const CLUB_CORE_ACCESS_STATE = 'clubCore.accessState' as const

export type ClubScope = { tenantId: string; organizationId: string }

/** A restricted club with the cause of its restriction (#2019; a missing or unknown stored cause is `pilot_ended`). */
export type RestrictedClub = ClubScope & { cause: RestrictionCause }

export type ClubCoreAccessState = {
  /** The club administrator's read model on the club's today, or null without a state. */
  viewOf(club: ClubScope, now?: Date): Promise<ClubAccessStateView | null>
  /** Whether restrictions act at all: the switch is on and the instance may act (DD-AS05). */
  restrictionsActive(): boolean
  /**
   * The restricted club of a tenant (one club = one tenant, DD-M01): its live state's stage is `read_only` or
   * `due_for_deletion` and restrictions are active; null otherwise (no state, another stage, restrictions off). Reads
   * only that tenant's row. The cause only picks the refusals' texts (#2019).
   */
  restrictedClubOf(tenantId: string): Promise<RestrictedClub | null>
  /** True when the user holds `club_admin` in the club (the scope contract's grants, never a role name). */
  holdsClubAdmin(club: ClubScope, userId: string): Promise<boolean>
}

const RESTRICTING_STAGES = RESTRICTION_STAGES.filter((stage) => stageRestricts(stage))

/** A stored row as the pure rules see it; a restriction without a stored cause reads as `pilot_ended`. */
export function storedStateOf(row: ClubAccessState): StoredAccessState {
  const restriction =
    row.restrictionStage && row.restrictionStartedOn && row.readOnlyFrom && row.deletionDate
      ? {
          stage: row.restrictionStage as RestrictionStage,
          cause: (row.restrictionCause as RestrictionCause | null | undefined) ?? DEFAULT_RESTRICTION_CAUSE,
          startedOn: row.restrictionStartedOn,
          readOnlyFrom: row.readOnlyFrom,
          deletionDate: row.deletionDate,
        }
      : null
  return {
    status: row.status as AccessStatus,
    termEndsOn: row.termEndsOn ?? null,
    firstPaidMonth: row.firstPaidMonth ?? null,
    priceGuaranteedUntil: row.priceGuaranteedUntil ?? null,
    contactEmail: row.contactEmail ?? null,
    restriction,
    ending30SentAt: row.ending30SentAt ?? null,
    ending7SentAt: row.ending7SentAt ?? null,
    graceNoticeSentAt: row.graceNoticeSentAt ?? null,
    readOnlyNoticeSentAt: row.readOnlyNoticeSentAt ?? null,
    deletion30SentAt: row.deletion30SentAt ?? null,
    deletion7SentAt: row.deletion7SentAt ?? null,
  }
}

export function createClubCoreAccessState(container: AwilixContainer, env: Env = process.env): ClubCoreAccessState {
  return {
    async viewOf(club, now = new Date()) {
      const em = container.resolve<EntityManager>('em').fork()
      const row = await em.findOne(ClubAccessState, {
        tenantId: club.tenantId,
        organizationId: club.organizationId,
        deletedAt: null,
      })
      if (!row) return null
      const settings = await container.resolve<ClubCoreSettingsService>('clubCoreSettings').get(club, em)
      return accessStateView(storedStateOf(row), clubTodayIn(now, settings.values.timezone), restrictionSwitchOn(env))
    },
    restrictionsActive() {
      return restrictionsActiveIn(env)
    },
    async restrictedClubOf(tenantId) {
      if (!restrictionsActiveIn(env)) return null
      const row = await container
        .resolve<EntityManager>('em')
        .fork()
        .findOne(
          ClubAccessState,
          { tenantId, restrictionStage: { $in: RESTRICTING_STAGES }, deletedAt: null },
          { fields: ['id', 'tenantId', 'organizationId', 'restrictionCause'] },
        )
      return row
        ? {
            tenantId: row.tenantId,
            organizationId: row.organizationId,
            cause: storedRestrictionCause(row.restrictionCause),
          }
        : null
    },
    async holdsClubAdmin(club, userId) {
      const grants = await scopeContract.resolve({
        container,
        auth: { sub: userId, tenantId: club.tenantId, orgId: club.organizationId },
        selectedOrganizationId: club.organizationId,
      })
      return grants.some((grant) => grant.kind === 'club_admin')
    },
  }
}
