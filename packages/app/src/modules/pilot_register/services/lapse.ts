// The lapse rule at run time (pilot register spec *Proposed Solution* 8, REQ-PR12; owner decisions of 2026-12-02 on
// #983 and #1027). Three guards share one lookup: the restricted club of a caller is the counted, live register row of
// the caller's tenant (one club = one tenant, DD-M01) whose lapse stage is `read_only` or `due_for_deletion`. Every
// guard is inert unless the operator switch `VEREINO_PILOT_LAPSE_RULE=on` is set and the register may act (production,
// or the integration runner's allow flag), so with the switch off nothing here reads anything. The guards only refuse;
// they never grant what the platform's own checks deny.
//
// - `readOnlyRefusal`: the global command interceptor `pilot_register.lapse-read-only` (403 `club_read_only`) for a
//   write by a signed-in user or API key of the club; the club's jobs and the operator's shell (no user) are not
//   refused, so the export worker, the lapse step itself and `club_core delete-club` keep working. The data-subject
//   rights (consent withdrawal, correction, departure and erasure; #1233, security report M-1) are never refused.
// - `lapsedApiRefusal`: the request guard `apiRequestGuard` the API catch-all calls after authorization (Vereino local
//   patch, #1027): any request of a user without `club_admin` → 403 `club_access_lapsed`, except sign-in, session,
//   own-profile routes and the member routes of the data-subject rights (#1233).
// - `lapsedPageRedirect`: the `/club` and `/backend` page middleware: the same users go to the message page, except
//   on the profile and leave pages (#1233).
// - `createPublicIntakeGuard`: the optional service `pilotRegisterPublicIntake` the sessionless public intakes call
//   once they have narrowed to a club; a restricted club answers 403 `club_unavailable` (#1233, security report M-2).
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import type { AuthContext } from '@open-mercato/shared/lib/auth/server'
import { createLogger } from '@open-mercato/shared/lib/logger'
import { jobCommandContext, scopeContract } from '@/modules/foundation'
import { pilotRegisterErrors } from '../api/errors'
import { PilotRecord } from '../data/entities'
import { clubSettingsIdOf } from '../data/queries'
import {
  LAPSED_PAGE_PATH,
  READ_ONLY_DAYS,
  apiPathAllowedWhileLapsed,
  commandAllowedWhileReadOnly,
  isLapseRuleEnabled,
  pagePathAllowedWhileLapsed,
} from '../lib/lapse'
import { registerMayAct } from '../lib/operator-scope'
import { operatorScopeOf, type ClubScope } from './register'

type Env = Readonly<Record<string, string | undefined>>

const logger = createLogger('pilot_register').child({ component: 'lapse' })

/** Whether the guards act at all: the switch is on and the register may act on this instance. */
export function lapseGuardsActive(env: Env = process.env): boolean {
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

/**
 * The restricted club of a tenant (read-only or due for deletion), or null: no operator scope, the operator's own
 * tenant, no row, a row not counted or of a deleted club, or a stage that restricts nothing.
 */
export async function restrictedClubOf(container: AwilixContainer, tenantId: string): Promise<ClubScope | null> {
  const scope = await operatorScopeOf(container)
  if (!scope || scope.tenantId === tenantId) return null
  const em = container.resolve<EntityManager>('em').fork()
  const row = await em.findOne(
    PilotRecord,
    {
      ...scope,
      clubTenantId: tenantId,
      lapseStage: { $in: ['read_only', 'due_for_deletion'] },
      counted: true,
      clubDeletedAt: null,
      deletedAt: null,
    },
    { fields: ['id', 'clubTenantId', 'clubOrganizationId'] },
  )
  return row ? { tenantId: row.clubTenantId, organizationId: row.clubOrganizationId } : null
}

type CommandCall = {
  commandId: string
  input: unknown
  auth: AuthContext | null
  container: AwilixContainer
}

/** The refusal of a write in a read-only club (403 `club_read_only`), or null to let it run. */
export async function readOnlyRefusal(
  call: CommandCall,
  env: Env = process.env,
): Promise<{ status: number; body: Record<string, unknown> } | null> {
  if (!lapseGuardsActive(env)) return null
  const auth = call.auth
  if (!auth?.sub || !auth.tenantId) return null
  const actorId = auth.isApiKey ? null : auth.sub
  if (commandAllowedWhileReadOnly(call.commandId, call.input as { id?: unknown } | null, actorId)) return null
  if (!(await restrictedClubOf(call.container, auth.tenantId))) return null
  const error = await pilotRegisterErrors.create('club_read_only')
  return { status: error.status, body: error.body }
}

type RequestCall = { auth: AuthContext | null; pathname: string; container: AwilixContainer }

/**
 * The user of a restricted club who is refused (no `club_admin` grant), or null. An API key acts for its user; a key
 * without one is refused like any other caller without the grant.
 */
async function lapsedUser(call: RequestCall): Promise<boolean> {
  const auth = call.auth
  if (!auth?.sub || !auth.tenantId) return false
  const club = await restrictedClubOf(call.container, auth.tenantId)
  if (!club) return false
  const userId = auth.isApiKey ? (auth.userId ?? null) : auth.sub
  return !(userId && (await holdsClubAdmin(call.container, club, userId)))
}

/** The answer to an API request of such a user (403 `club_access_lapsed`), or null to let it run. */
export async function lapsedApiRefusal(call: RequestCall, env: Env = process.env): Promise<Response | null> {
  if (!lapseGuardsActive(env) || apiPathAllowedWhileLapsed(call.pathname)) return null
  if (!(await lapsedUser(call))) return null
  const error = await pilotRegisterErrors.create('club_access_lapsed')
  return Response.json(error.body, { status: error.status })
}

/**
 * Where a page request goes: such a user to the message page; anybody else who opens the message page to `/club`;
 * null to let the page render.
 */
export async function lapsedPageRedirect(call: RequestCall, env: Env = process.env): Promise<string | null> {
  const messagePage = call.pathname === LAPSED_PAGE_PATH
  if (!lapseGuardsActive(env)) return messagePage ? '/club' : null
  const lapsed = await lapsedUser(call)
  if (messagePage) return lapsed ? null : '/club'
  // The pages of the data-subject rights stay open to such a user (#1233, M-1).
  if (pagePathAllowedWhileLapsed(call.pathname)) return null
  return lapsed ? LAPSED_PAGE_PATH : null
}

/** The refusal of a sessionless public intake (#1233, M-2): 403 `club_unavailable`. */
export type PublicIntakeGuard = {
  /** Throws 403 `club_unavailable` when the club is read-only or due for deletion; returns otherwise. */
  assertOpen(scope: ClubScope): Promise<void>
}

/**
 * The optional DI service `pilotRegisterPublicIntake` (#1233, security report M-2), registered only while the guards
 * act: the sessionless public flows that collect a new person's data (section applications and their confirmation,
 * open event entries and their confirmation, facility rental requests and their verification) call it once they have
 * narrowed to the club the slug or the token named, and a club that is read-only or due for deletion answers "club
 * unavailable" instead of taking the data. It reads only the lapse stage of the row whose `club_tenant_id` is that
 * club's tenant (`restrictedClubOf`).
 */
export function createPublicIntakeGuard(container: AwilixContainer): PublicIntakeGuard {
  return {
    async assertOpen(scope) {
      const club = await restrictedClubOf(container, scope.tenantId)
      if (club && club.organizationId === scope.organizationId) await pilotRegisterErrors.throw('club_unavailable')
    },
  }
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
