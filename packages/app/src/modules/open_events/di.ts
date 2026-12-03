import type { AppContainer } from '@open-mercato/shared/lib/di/container'
import { registerClubDataContributor } from '@/modules/foundation'
import { OPEN_EVENTS_CLUB_TABLES } from './lib/club-tables'

/**
 * `open_events` (open tournaments spec phase 1, #1111): the club offboarding contributor of its tables
 * (`club_core export-club` / `delete-club`). Phase 2 adds the token-link services, the e-mails and the club jobs.
 */
export function register(container: AppContainer) {
  registerClubDataContributor(container, 'open_events', OPEN_EVENTS_CLUB_TABLES)
}
