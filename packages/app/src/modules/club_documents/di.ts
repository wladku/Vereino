import { asFunction } from 'awilix'
import type { AppContainer } from '@open-mercato/shared/lib/di/container'
import { registerNotificationTypes } from '@open-mercato/core/modules/notifications/lib/notification-type-registry'
import { registerClubDataContributor, registerEmailTemplate } from '@/modules/foundation'
import { CONFIRMATION_REQUESTED_EMAIL } from './emails/templates'
import { CLUB_DOCUMENTS_CLUB_TABLES } from './lib/club-tables'
import notificationTypes from './notifications'
import {
  CLUB_DOCUMENTS_DATA_EXPORT_CONTRIBUTOR,
  CLUB_DOCUMENTS_DEPARTURE_CONTRIBUTOR,
  createDataExportContribution,
  createDepartureContribution,
} from './services/people-contribution'

/**
 * `club_documents` (participation declarations spec phase 1, #1697): the club offboarding contributor of its tables,
 * the reminder e-mail and its in-app type (registered for every request and job container, so the dispatch worker
 * finds them), and the person data export and departure contributors `people.dataExport.club_documents` and
 * `people.departure.club_documents` (REQ-PD12), read by `people` with `hasRegistration`. No club job (DD-PD12).
 */
export function register(container: AppContainer) {
  registerClubDataContributor(container, 'club_documents', CLUB_DOCUMENTS_CLUB_TABLES)
  registerNotificationTypes(notificationTypes)
  registerEmailTemplate(container, CONFIRMATION_REQUESTED_EMAIL)
  container.register({
    [CLUB_DOCUMENTS_DATA_EXPORT_CONTRIBUTOR]: asFunction(() => createDataExportContribution()).scoped(),
    [CLUB_DOCUMENTS_DEPARTURE_CONTRIBUTOR]: asFunction(() => createDepartureContribution()).scoped(),
  })
}
