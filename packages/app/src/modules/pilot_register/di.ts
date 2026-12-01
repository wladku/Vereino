import type { AppContainer } from '@open-mercato/shared/lib/di/container'
import { declareClubJobs, registerClubDataContributor } from '@/modules/foundation'
import { PILOT_REGISTER_CLUB_JOBS } from './lib/club-jobs'
import { PILOT_REGISTER_CLUB_TABLES } from './lib/club-tables'

/**
 * `pilot_register` (pilot register spec phases 1–2, #993, #994): its tables in the club offboarding catalogue (the rows
 * are in the operator tenant, never a club's, so a club's export and deletion touch none of them) and the daily club job
 * `pilot_register:daily` (the monthly snapshot).
 */
export function register(container: AppContainer) {
  declareClubJobs(PILOT_REGISTER_CLUB_JOBS)
  registerClubDataContributor(container, 'pilot_register', PILOT_REGISTER_CLUB_TABLES)
}
