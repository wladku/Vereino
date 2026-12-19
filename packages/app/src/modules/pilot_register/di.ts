import type { AppContainer } from '@open-mercato/shared/lib/di/container'
import { registerNotificationTypes } from '@open-mercato/core/modules/notifications/lib/notification-type-registry'
import { declareClubJobs, registerClubDataContributor, registerEmailTemplate } from '@/modules/foundation'
import { operatorPilotEnding, operatorPilotLapse } from './emails/templates'
import { PILOT_REGISTER_CLUB_JOBS } from './lib/club-jobs'
import { getCliModules } from '@open-mercato/shared/modules/registry'
import { pilotRegisterClubTables } from './lib/club-tables'
import notificationTypes from './notifications'

/**
 * `pilot_register` (pilot register spec phases 1–4, #993, #994, #995, #1027): its tables in the club offboarding
 * catalogue (the rows are in the operator tenant, never a club's, so a club's export and deletion touch none of them),
 * the daily club job `pilot_register:daily` (the monthly snapshot, status moves, the lapse step, the club access state
 * sync and the operator's reminder and lapse e-mails) and the operator's e-mails with their in-app types (registered for
 * every request and job container, so the dispatch worker finds them). Everything a club sees or is restricted by — the
 * banner, the settings section, the club administrators' notices, the command, API and page guards, `/club/lapsed`, the
 * public intake refusal and the `account_links` hook — is `club_core`'s club access state since #1529, which the
 * register writes through `club_core.access_state.set`; it registers no guard (TEST-AS06). The usage table its migration
 * still creates is declared here unless the Enterprise module `usage_statistics` is registered (#1750); the module list
 * is the one `club_core`'s catalogue reads its contributors from.
 */
export function register(container: AppContainer) {
  declareClubJobs(PILOT_REGISTER_CLUB_JOBS)
  registerClubDataContributor(
    container,
    'pilot_register',
    pilotRegisterClubTables(getCliModules().map((mod) => mod.id)),
  )
  registerNotificationTypes(notificationTypes)
  registerEmailTemplate(container, operatorPilotEnding)
  registerEmailTemplate(container, operatorPilotLapse)
}
