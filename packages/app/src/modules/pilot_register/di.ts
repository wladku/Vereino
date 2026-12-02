import type { AppContainer } from '@open-mercato/shared/lib/di/container'
import { registerNotificationTypes } from '@open-mercato/core/modules/notifications/lib/notification-type-registry'
import { declareClubJobs, registerClubDataContributor, registerEmailTemplate } from '@/modules/foundation'
import { operatorPilotEnding, pilotEnding } from './emails/templates'
import { PILOT_REGISTER_CLUB_JOBS } from './lib/club-jobs'
import { PILOT_REGISTER_CLUB_TABLES } from './lib/club-tables'
import notificationTypes from './notifications'

/**
 * `pilot_register` (pilot register spec phases 1–3, #993, #994, #995): its tables in the club offboarding catalogue (the
 * rows are in the operator tenant, never a club's, so a club's export and deletion touch none of them), the daily club
 * job `pilot_register:daily` (the monthly snapshot, status moves and reminders), and the reminder e-mails with their
 * in-app types (registered for every request and job container, so the dispatch worker finds them).
 */
export function register(container: AppContainer) {
  declareClubJobs(PILOT_REGISTER_CLUB_JOBS)
  registerClubDataContributor(container, 'pilot_register', PILOT_REGISTER_CLUB_TABLES)
  registerNotificationTypes(notificationTypes)
  registerEmailTemplate(container, pilotEnding)
  registerEmailTemplate(container, operatorPilotEnding)
}
