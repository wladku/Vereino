import { asFunction, asValue } from 'awilix'
import type { AppContainer } from '@open-mercato/shared/lib/di/container'
import type { AuthContext } from '@open-mercato/shared/lib/auth/server'
import { registerNotificationTypes } from '@open-mercato/core/modules/notifications/lib/notification-type-registry'
import {
  PUBLIC_INTAKE_SERVICE,
  declareClubJobs,
  registerClubDataContributor,
  registerEmailTemplate,
} from '@/modules/foundation'
import {
  operatorPilotEnding,
  operatorPilotLapse,
  pilotEnding,
  pilotLapse,
  usageQuietBack,
  usageQuietReminder,
  usageQuietStarted,
  usageWeekly,
} from './emails/templates'
import { PILOT_REGISTER_CLUB_JOBS } from './lib/club-jobs'
import { PILOT_REGISTER_CLUB_TABLES } from './lib/club-tables'
import notificationTypes from './notifications'
import { ACCOUNT_LINKS_CLUB_LAPSE, createAccountLinksClubLapse } from './services/account-links-lapse'
import { createPublicIntakeGuard, lapseGuardsActive, lapsedApiRefusal } from './services/lapse'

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

/**
 * `pilot_register` (pilot register spec phases 1–4, #993, #994, #995, #1027): its tables in the club offboarding
 * catalogue (the rows are in the operator tenant, never a club's, so a club's export and deletion touch none of them),
 * the daily club job `pilot_register:daily` (the monthly snapshot, status moves, reminders and the lapse step), the
 * reminder and lapse e-mails with their in-app types (registered for every request and job container, so the dispatch
 * worker finds them), and — only while the lapse switch is on — the API request guard `apiRequestGuard`, which
 * refuses the users without `club_admin` of a club made read-only by its lapsed pilot, and the optional service
 * `pilotRegisterPublicIntake`, which the sessionless public intakes call to refuse such a club (#1233, M-2). The
 * optional hook `account_links.clubLapse` (#1262) answers `account_links` the same rule for a linked club; it is inert
 * while the switch is off.
 */
export function register(container: AppContainer) {
  declareClubJobs(PILOT_REGISTER_CLUB_JOBS)
  registerClubDataContributor(container, 'pilot_register', PILOT_REGISTER_CLUB_TABLES)
  registerNotificationTypes(notificationTypes)
  registerEmailTemplate(container, pilotEnding)
  registerEmailTemplate(container, operatorPilotEnding)
  registerEmailTemplate(container, pilotLapse)
  registerEmailTemplate(container, operatorPilotLapse)
  // Operator usage statistics phase 2 (#1397): the quiet e-mails and the weekly summary.
  registerEmailTemplate(container, usageQuietStarted)
  registerEmailTemplate(container, usageQuietReminder)
  registerEmailTemplate(container, usageQuietBack)
  registerEmailTemplate(container, usageWeekly)
  container.register({ [ACCOUNT_LINKS_CLUB_LAPSE]: asFunction(() => createAccountLinksClubLapse(container)).scoped() })
  if (lapseGuardsActive()) {
    const guard: ApiRequestGuard = (call) => lapsedApiRefusal({ auth: call.auth, pathname: call.pathname, container })
    container.register({
      apiRequestGuard: asValue(guard),
      [PUBLIC_INTAKE_SERVICE]: asValue(createPublicIntakeGuard(container)),
    })
  }
}
