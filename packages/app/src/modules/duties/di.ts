import { asFunction } from 'awilix'
import type { AppContainer } from '@open-mercato/shared/lib/di/container'
import { registerNotificationTypes } from '@open-mercato/core/modules/notifications/lib/notification-type-registry'
import { declareClubJobs, registerClubDataContributor, registerEmailTemplate } from '@/modules/foundation'
import type { DutiesSwitch } from '../people/services/duties-switch'
import { DUTIES_EMAIL_TEMPLATES } from './emails/templates'
import { DUTIES_CLUB_JOBS } from './lib/club-jobs'
import { DUTIES_CLUB_TABLES } from './lib/club-tables'
import notificationTypes from './notifications'
import {
  DUTIES_DATA_EXPORT_CONTRIBUTOR,
  DUTIES_DEPARTURE_CONTRIBUTOR,
  createDataExportContribution,
  createDepartureContribution,
} from './services/people-contribution'
import { readClubSettings } from './services/session'

/** The token `people` reads (`PEOPLE_DUTIES_SWITCH` of `people/services/duties-switch.ts`; #1181). */
const DUTIES_SWITCH = 'people.dutiesSwitch'

/**
 * `duties` (volunteer duty spec phase 1, #1126): the daily club job (purge, the "duties off" reconciliation and the
 * slot-vs-session reconcile), the club offboarding contributor of its tables, the notice e-mails and their in-app types
 * (registered for every request and job container, so the dispatch worker finds them), and the person data export and
 * departure contributors `people.dataExport.duties` and `people.departure.duties` (REQ-VD08, Q-VD06a), read by `people`
 * with `hasRegistration`. #1181 adds `people.dutiesSwitch`, the club's duties switch on the member profile, so the member
 * bar lists Duties behind More only while duties are on.
 */
export function register(container: AppContainer) {
  declareClubJobs(DUTIES_CLUB_JOBS)
  registerClubDataContributor(container, 'duties', DUTIES_CLUB_TABLES)
  registerNotificationTypes(notificationTypes)
  for (const template of DUTIES_EMAIL_TEMPLATES) registerEmailTemplate(container, template)
  container.register({
    [DUTIES_DATA_EXPORT_CONTRIBUTOR]: asFunction(() => createDataExportContribution()).scoped(),
    [DUTIES_DEPARTURE_CONTRIBUTOR]: asFunction(() => createDepartureContribution(container)).scoped(),
    [DUTIES_SWITCH]: asFunction((): DutiesSwitch => ({
      enabled: async (scope) => (await readClubSettings(container, scope)).enabled,
    })).scoped(),
  })
}
