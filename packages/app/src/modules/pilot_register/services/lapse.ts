// The lapse rule's run-time helpers of the writer (pilot register spec *Proposed Solution* 8, REQ-PR12; owner decisions
// of 2026-12-02 on #983 and #1027). The guards that enforce a restriction (command interceptor, API request guard, page
// middleware, public intake, the `account_links` hook) belong to `club_core`'s club access state since #1529 (club
// access state spec phase 2): the register moves its own row through the lapse stages, syncs the club's access state
// and starts or withdraws the club's offboarding notice; it registers no guard.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import { createLogger } from '@open-mercato/shared/lib/logger'
import { jobCommandContext, scopeContract } from '@/modules/foundation'
import { clubSettingsIdOf } from '../data/queries'
import { READ_ONLY_DAYS, isLapseRuleEnabled } from '../lib/lapse'
import { registerMayAct } from '../lib/operator-scope'
import type { ClubScope } from './register'

type Env = Readonly<Record<string, string | undefined>>

const logger = createLogger('pilot_register').child({ component: 'lapse' })

/**
 * Whether a restricting stage restricts the club on this instance: the switch is on and the instance may act (the same
 * rule `club_core`'s guards apply, DD-AS05); shown by `pilot_register lapse-status`.
 */
export function lapseRestrictionsActive(env: Env = process.env): boolean {
  return isLapseRuleEnabled(env) && registerMayAct(env)
}

/** True when the user holds `club_admin` in the club (the scope contract's grants, never a role name). */
export async function holdsClubAdmin(container: AwilixContainer, club: ClubScope, userId: string): Promise<boolean> {
  const grants = await scopeContract.resolve({
    container,
    auth: { sub: userId, tenantId: club.tenantId, orgId: club.organizationId },
    selectedOrganizationId: club.organizationId,
  })
  return grants.some((grant) => grant.kind === 'club_admin')
}

export type OffboardingNoticeResult = { deleteAfter: string | null; changed: boolean } | null

/**
 * Sets (`cancel: false`, 90 days) or withdraws the club's offboarding notice through `club_core.clubs.offboard`, run in
 * the club's own scope with the system actor (DD-PR11). The notice is what lets the club administrator export the club
 * and lets the operator's `delete-club` run after the 90 days; the command keeps a notice already given. Null when the
 * club has no settings row (nothing to set).
 */
export async function setOffboardingNotice(
  container: AwilixContainer,
  club: ClubScope,
  cancel: boolean,
): Promise<OffboardingNoticeResult> {
  const settingsId = await clubSettingsIdOf(container.resolve<EntityManager>('em').fork(), club)
  if (!settingsId) {
    logger.warn('Pilot lapse: the club has no settings row, no offboarding notice changed', { ...club, cancel })
    return null
  }
  const { result } = await container
    .resolve<CommandBus>('commandBus')
    .execute<Record<string, unknown>, { deleteAfter: string | null; changed: boolean }>('club_core.clubs.offboard', {
      input: { settingsId, noticeDays: READ_ONLY_DAYS, cancel },
      ctx: jobCommandContext(container, club),
    })
  return { deleteAfter: result.deleteAfter, changed: result.changed }
}
