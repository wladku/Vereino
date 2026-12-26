// The guards of the club access state (club access state spec REQ-AS04, REQ-AS05, DD-AS05, DD-AS11; #1529; moved
// unchanged in behaviour from the pilot register's lapse rule, REQ-PR12, #1027, #1233, #1262). Every guard reads the
// restricted club through `clubCore.accessState` — the club's own `club_core_access_states` row in the caller's tenant,
// or in the one club a caller has already narrowed to — and is inert unless restrictions are active (the switch
// `VEREINO_PILOT_LAPSE_RULE=on` and an instance that may act). The guards only refuse; they never grant what the
// platform's own checks deny.
//
// - `readOnlyRefusal`: the global command interceptor `club_core.access-read-only` (403 `club_read_only`) for a write
//   by a signed-in user or API key of the club; the club's jobs and the operator's shell (no user) are not refused, so
//   the export worker, a writer's job and `club_core delete-club` keep working. The data-subject rights are never
//   refused.
// - `restrictedApiRefusal`: the request guard `apiRequestGuard` the API catch-all calls after authorization (Vereino
//   local patch, #1027): any request of a user without `club_admin` → 403 `club_access_lapsed`, except sign-in,
//   session, own-profile routes and the member routes of the data-subject rights.
// - `restrictedPageMiddleware`: the `/club` and `/backend` page middleware `club_core.access-restriction`: the same
//   users go to the message page `/club/lapsed`, except on the profile and leave pages.
// - `createPublicIntakeGuard`: the optional service `clubCore.publicIntake` the sessionless public intakes call once
//   they have narrowed to a club; a restricted club answers 403 `club_unavailable`.
// - `createAccountLinksClubAccess`: the optional hook `account_links.clubAccess`, the same rule for a linked club.
//
// The text of `club_read_only` and `club_access_lapsed` follows the restriction's cause (#2019, `restrictionRefusal`):
// an overdue payment replaces the pilot text; the code, the 403 and the refusal never change.
import type { AwilixContainer } from 'awilix'
import type { AuthContext } from '@open-mercato/shared/lib/auth/server'
import { CrudHttpError } from '@open-mercato/shared/lib/crud/errors'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import { createLogger } from '@open-mercato/shared/lib/logger'
import { CONTINUE_PAGE_MIDDLEWARE, type PageMiddlewareResult } from '@open-mercato/shared/modules/middleware/page'
import type { PublicIntakeGuard } from '@/modules/foundation'
import { clubCoreErrors } from '../api/errors'
import {
  RESTRICTED_PAGE_PATH,
  apiPathAllowedWhileRestricted,
  commandAllowedWhileRestricted,
  pagePathAllowedWhileRestricted,
  restrictionRefusalMessageKey,
  type RestrictionRefusalCode,
} from '../lib/access-guards'
import type { RestrictionCause } from '../lib/access-state'
import { CLUB_CORE_ACCESS_STATE, type ClubCoreAccessState, type ClubScope, type RestrictedClub } from './access-state'

const logger = createLogger('club_core').child({ component: 'access-guards' })

/**
 * The request guard the API catch-all calls after authorization (`src/app/api/[...slug]/route.ts`, Vereino local patch
 * #1027): a response refuses the request, null lets it run. `pathname` is the route path without `/api`.
 */
export type ApiRequestGuard = (call: {
  auth: AuthContext
  method: string
  pathname: string
  request: Request
}) => Promise<Response | null>

/** The token `account_links` reads (`CLUB_ACCESS_TOKEN` in `account_links/services/club-access.ts`). */
export const ACCOUNT_LINKS_CLUB_ACCESS = 'account_links.clubAccess'

export type AccountLinksClubAccess = {
  readRefused(club: ClubScope, userId: string): Promise<boolean>
  assertWritable(club: ClubScope): Promise<void>
}

function accessStateOf(container: AwilixContainer): ClubCoreAccessState {
  return container.resolve<ClubCoreAccessState>(CLUB_CORE_ACCESS_STATE)
}

/**
 * The coded refusal of a restricted club, its text chosen by the restriction's cause (#2019): the table text for
 * `pilot_ended`, the overdue payment text otherwise. The cause comes with the same read that found the restriction, so
 * the refusal never waits on a second read; an unknown cause keeps the table text.
 */
export async function restrictionRefusal(
  code: RestrictionRefusalCode,
  cause: RestrictionCause,
): Promise<CrudHttpError> {
  const error = await clubCoreErrors.create(code)
  const messageKey = restrictionRefusalMessageKey(code, cause)
  if (!messageKey) return error
  const { translate } = await resolveTranslations()
  return new CrudHttpError(error.status, { ...error.body, error: translate(messageKey, String(error.body.error)) })
}

type CommandCall = {
  commandId: string
  input: unknown
  auth: AuthContext | null
  container: AwilixContainer
}

/** The refusal of a write in a restricted club (403 `club_read_only`), or null to let it run. */
export async function readOnlyRefusal(
  call: CommandCall,
): Promise<{ status: number; body: Record<string, unknown> } | null> {
  const access = accessStateOf(call.container)
  if (!access.restrictionsActive()) return null
  const auth = call.auth
  if (!auth?.sub || !auth.tenantId) return null
  const actorId = auth.isApiKey ? null : auth.sub
  if (commandAllowedWhileRestricted(call.commandId, call.input as { id?: unknown } | null, actorId)) return null
  const club = await access.restrictedClubOf(auth.tenantId)
  if (!club) return null
  const error = await restrictionRefusal('club_read_only', club.cause)
  return { status: error.status, body: error.body }
}

type RequestCall = { auth: AuthContext | null; pathname: string; container: AwilixContainer }

/**
 * The restricted club of a user who is refused there (no `club_admin` grant), or null. An API key acts for its user; a
 * key without one is refused like any other caller without the grant.
 */
async function restrictedClubRefusing(
  access: ClubCoreAccessState,
  auth: AuthContext | null,
): Promise<RestrictedClub | null> {
  if (!auth?.sub || !auth.tenantId) return null
  const club = await access.restrictedClubOf(auth.tenantId)
  if (!club) return null
  const userId = auth.isApiKey ? (auth.userId ?? null) : auth.sub
  return userId && (await access.holdsClubAdmin(club, userId)) ? null : club
}

/** The answer to an API request of such a user (403 `club_access_lapsed`), or null to let it run. */
export async function restrictedApiRefusal(call: RequestCall): Promise<Response | null> {
  const access = accessStateOf(call.container)
  if (!access.restrictionsActive() || apiPathAllowedWhileRestricted(call.pathname)) return null
  const club = await restrictedClubRefusing(access, call.auth)
  if (!club) return null
  const error = await restrictionRefusal('club_access_lapsed', club.cause)
  return Response.json(error.body, { status: error.status })
}

/**
 * Where a page request goes: such a user to the message page; anybody else who opens the message page to `/club`;
 * null to let the page render.
 */
export async function restrictedPageRedirect(call: RequestCall): Promise<string | null> {
  const messagePage = call.pathname === RESTRICTED_PAGE_PATH
  const access = accessStateOf(call.container)
  if (!access.restrictionsActive()) return messagePage ? '/club' : null
  const restricted = (await restrictedClubRefusing(access, call.auth)) !== null
  if (messagePage) return restricted ? null : '/club'
  // The pages of the data-subject rights stay open to such a user (#1233, M-1).
  if (pagePathAllowedWhileRestricted(call.pathname)) return null
  return restricted ? RESTRICTED_PAGE_PATH : null
}

/** The page middleware's answer: the redirect, or continue. A failure keeps the page (the API guard still refuses). */
export async function restrictedPageMiddleware(
  pathname: string,
  auth: AuthContext,
  container: () => Promise<AwilixContainer>,
): Promise<PageMiddlewareResult> {
  if (!auth?.sub) return CONTINUE_PAGE_MIDDLEWARE
  try {
    const location = await restrictedPageRedirect({ auth, pathname, container: await container() })
    return location && location !== pathname ? { action: 'redirect', location } : CONTINUE_PAGE_MIDDLEWARE
  } catch (error: unknown) {
    logger.warn('Club access page check skipped; the page stays', { pathname, err: error })
    return CONTINUE_PAGE_MIDDLEWARE
  }
}

/**
 * The optional DI service `clubCore.publicIntake` (foundation `PUBLIC_INTAKE_SERVICE`, called through
 * `assertClubTakesPublicData`), registered only while restrictions are active: the sessionless public flows that
 * collect a new person's data call it once they have narrowed to the club the slug or the token named, and a
 * restricted club answers "club unavailable" instead of taking the data. It reads only that club's own state.
 */
export function createPublicIntakeGuard(container: AwilixContainer): PublicIntakeGuard {
  return {
    async assertOpen(scope) {
      const club = await accessStateOf(container).restrictedClubOf(scope.tenantId)
      if (club && club.organizationId === scope.organizationId) await clubCoreErrors.throw('club_unavailable')
    },
  }
}

/**
 * The optional hook `account_links.clubAccess` (#1262): `account_links` asks it about one linked club at a time, in
 * that club's own scope, and never imports `club_core`'s internals. Inert while restrictions are off.
 */
export function createAccountLinksClubAccess(container: AwilixContainer): AccountLinksClubAccess {
  return {
    // "All clubs" (`GET all/actions`, `all/calendar`): the club's user is refused like the API guard refuses them on
    // the club's own address — restricted club, no `club_admin` there.
    async readRefused(club, userId) {
      const access = accessStateOf(container)
      const restricted = await access.restrictedClubOf(club.tenantId)
      if (!restricted) return false
      return !(await access.holdsClubAdmin(restricted, userId))
    },
    // Link, merge and unlink: a restricted club takes no write, whoever asks (as `readOnlyRefusal` for a club user).
    async assertWritable(club) {
      const restricted = await accessStateOf(container).restrictedClubOf(club.tenantId)
      if (restricted) throw await restrictionRefusal('club_read_only', restricted.cause)
    },
  }
}
