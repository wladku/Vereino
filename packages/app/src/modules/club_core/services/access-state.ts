// `clubCore.accessState` (club access state spec *Proposed Solution* 3, REQ-AS02, REQ-AS05; Q-AS02 approved by the owner
// on #1529, 2026-12-13): the public read of a club's access state. Every read is in the caller's own club scope (the
// session's trusted scope, or a club a caller has already narrowed to); none needs a system-scope exception. A club
// without a row has no state: nothing is shown and nothing is restricted.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { ClubAccessState } from '../data/entities'
import {
  accessStateView,
  clubTodayIn,
  restrictionSwitchOn,
  type AccessStatus,
  type ClubAccessStateView,
  type RestrictionStage,
  type StoredAccessState,
} from '../lib/access-state'
import type { ClubCoreSettingsService } from './settings'

type Env = Readonly<Record<string, string | undefined>>

export const CLUB_CORE_ACCESS_STATE = 'clubCore.accessState' as const

export type ClubScope = { tenantId: string; organizationId: string }

export type ClubCoreAccessState = {
  /** The club administrator's read model on the club's today, or null without a state. */
  viewOf(club: ClubScope, now?: Date): Promise<ClubAccessStateView | null>
}

/** A stored row as the pure rules see it. */
export function storedStateOf(row: ClubAccessState): StoredAccessState {
  const restriction =
    row.restrictionStage && row.restrictionStartedOn && row.readOnlyFrom && row.deletionDate
      ? {
          stage: row.restrictionStage as RestrictionStage,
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
  }
}
