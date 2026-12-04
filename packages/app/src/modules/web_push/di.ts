import type { AppContainer } from '@open-mercato/shared/lib/di/container'
import { declareClubJobs, registerClubDataContributor } from '@/modules/foundation'
import { WEB_PUSH_CLUB_JOBS } from './lib/club-jobs'
import { WEB_PUSH_CLUB_TABLES } from './lib/club-tables'

/**
 * `web_push` (web push spec phase 1, #1123): the two club jobs (the sweep of waiting rows, the daily cleanup) and the
 * club offboarding contributor of its three tables.
 */
export function register(container: AppContainer) {
  declareClubJobs(WEB_PUSH_CLUB_JOBS)
  registerClubDataContributor(container, 'web_push', WEB_PUSH_CLUB_TABLES)
}
