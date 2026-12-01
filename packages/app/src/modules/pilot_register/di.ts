import type { AppContainer } from '@open-mercato/shared/lib/di/container'
import { registerClubDataContributor } from '@/modules/foundation'
import { PILOT_REGISTER_CLUB_TABLES } from './lib/club-tables'

/**
 * `pilot_register` (pilot register spec phase 1, #993): its table in the club offboarding catalogue. The rows are in
 * the operator tenant, never a club's, so a club's export and deletion touch none of them.
 */
export function register(container: AppContainer) {
  registerClubDataContributor(container, 'pilot_register', PILOT_REGISTER_CLUB_TABLES)
}
