import { asFunction } from 'awilix'
import type { AppContainer } from '@open-mercato/shared/lib/di/container'
import { registerNotificationTypes } from '@open-mercato/core/modules/notifications/lib/notification-type-registry'
import { declareClubJobs, registerClubDataContributor, registerEmailTemplate } from '@/modules/foundation'
import { LIFTS_EMAIL_TEMPLATES } from './emails/templates'
import { LIFTS_CLUB_JOBS } from './lib/club-jobs'
import { LIFTS_CLUB_TABLES } from './lib/club-tables'
import notificationTypes from './notifications'
import {
  LIFTS_DATA_EXPORT_CONTRIBUTOR,
  LIFTS_DEPARTURE_CONTRIBUTOR,
  createDataExportContribution,
  createDepartureContribution,
} from './services/people-contribution'

/**
 * `lifts` (parent lifts spec phase 1, #922): the daily club job (purge and the "lifts off" reconciliation), the club
 * offboarding contributor of its four tables, the notice e-mails and their in-app types (registered for every request
 * and job container, so the dispatch worker finds them), and the person data export and departure contributors
 * `people.dataExport.lifts` and `people.departure.lifts` (REQ-LF13), read by `people` with `hasRegistration`.
 */
export function register(container: AppContainer) {
  declareClubJobs(LIFTS_CLUB_JOBS)
  registerClubDataContributor(container, 'lifts', LIFTS_CLUB_TABLES)
  registerNotificationTypes(notificationTypes)
  for (const template of LIFTS_EMAIL_TEMPLATES) registerEmailTemplate(container, template)
  container.register({
    [LIFTS_DATA_EXPORT_CONTRIBUTOR]: asFunction(() => createDataExportContribution()).scoped(),
    [LIFTS_DEPARTURE_CONTRIBUTOR]: asFunction(() => createDepartureContribution(container)).scoped(),
  })
}
