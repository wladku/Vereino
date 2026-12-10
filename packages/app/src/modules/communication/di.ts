import { asValue } from 'awilix'
import type { AppContainer } from '@open-mercato/shared/lib/di/container'
import { pilotRegisterUsageToken } from '@vereino/core'
import { registerNotificationTypes } from '@open-mercato/core/modules/notifications/lib/notification-type-registry'
import { registerEmailTemplate, registerClubDataContributor, registerPilotSeedContributor } from '@/modules/foundation'
import { announcementTemplate, replyTemplate, sessionCancelledTemplate, sessionMovedTemplate } from './emails/templates'
import notificationTypes from './notifications'
import { COMMUNICATION_CLUB_TABLES } from './lib/club-tables'
import { COMMUNICATION_DATA_EXPORT_CONTRIBUTOR, dataExportContribution } from './services/data-export-contribution'
import { communicationPilotSeedContributor } from './services/pilot-seed-contributor'
import { communicationUsageContributor } from './services/usage-contributor'
import {
  COMMUNICATION_ALL_CLUBS_CONTRIBUTOR,
  createCommunicationAllClubsContributor,
} from './services/all-clubs-contribution'

/**
 * The e-mail templates of `communication` (foundation III P-31): `communication.announcement`, `communication.reply`
 * `communication.session_cancelled` and `communication.session_moved` (#271) under `vereino.emailTemplate.<id>`, read by the foundation's dispatch worker.
 * Registered for every request and job container, so the worker process finds them too.
 *
 * The in-app types of `notifications.ts` are also added to the platform's type registry here: the platform fills that
 * registry only in the web runtime, so the dispatch worker's `getNotificationType` would not find
 * `communication.announcement` in the queue worker process (the in-app deliveries would fail `render_failed`). The
 * registry is a map keyed by the type id, so repeating the registration is harmless.
 *
 * `people.dataExport.communication` (person data export spec DD-X01, #527): the data export contributor `people` reads
 * with `hasRegistration` (`people/services/data-export.ts`) — the subject's threads, own participation, read markers and
 * own messages. Stateless and read only: it works in the caller's EntityManager.
 */
export function register(container: AppContainer) {
  registerClubDataContributor(container, 'communication', COMMUNICATION_CLUB_TABLES)
  // `club_core.pilotSeed.communication` (pilot club seed spec PL-D04, #968): group threads, the announcement.
  registerPilotSeedContributor(container, communicationPilotSeedContributor)
  registerNotificationTypes(notificationTypes)
  registerEmailTemplate(container, announcementTemplate)
  registerEmailTemplate(container, replyTemplate)
  registerEmailTemplate(container, sessionCancelledTemplate)
  registerEmailTemplate(container, sessionMovedTemplate)
  container.register({
    [COMMUNICATION_DATA_EXPORT_CONTRIBUTOR]: asValue(dataExportContribution),
    [COMMUNICATION_ALL_CLUBS_CONTRIBUTOR]: asValue(createCommunicationAllClubsContributor()),
    // `pilotRegisterUsage.communication` (operator usage statistics spec DD-US02; #1396): the messages of a club day by
    // staff and by families, which `pilot_register`'s daily club job reads with `hasRegistration`. Integers only;
    // stateless, in the caller's `em`.
    [pilotRegisterUsageToken('communication')]: asValue(communicationUsageContributor),
  })
}
