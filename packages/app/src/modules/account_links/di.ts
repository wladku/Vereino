import { asFunction, asValue } from 'awilix'
import type { AppContainer } from '@open-mercato/shared/lib/di/container'
import {
  CLUB_TITLE_TOKEN,
  SESSION_POLICY_TOKEN,
  declareClubJobs,
  registerClubDataContributor,
  registerClubDeleteBeyondTenant,
} from '@/modules/foundation'
import { ACCOUNT_LINKS_CLUB_JOBS } from './lib/club-jobs'
import { ACCOUNT_LINKS_CLUB_TABLES } from './lib/club-tables'
import { accountLinksClubDeletion } from './services/club-data'
import { createClubTitleHook } from './services/club-title'
import { ACCOUNT_LINKS_HANDOFFS, createHandoffService } from './services/handoffs'
import { createSessionPolicy } from './services/session-policy'

/**
 * `account_links` (guardian account spec phase 1, #1139): the handoff code service, the strictest-role hook
 * `foundation.sessionPolicy` (DD-GA07), the daily cleanup club job, the club offboarding contributor of its tables and
 * the club deletion's part in other clubs (BR-GA11), and the club name in linked people's notification titles
 * `foundation.clubTitle` (DD-GA12, phase 5, #1143). The hooks are registered whatever `VEREINO_ACCOUNT_LINKS` says: rows
 * linked while the switch was on keep the stricter rule and the club names after it is turned off.
 */
export function register(container: AppContainer) {
  declareClubJobs(ACCOUNT_LINKS_CLUB_JOBS)
  registerClubDataContributor(container, 'account_links', ACCOUNT_LINKS_CLUB_TABLES)
  registerClubDeleteBeyondTenant(container, accountLinksClubDeletion)
  container.register({
    [ACCOUNT_LINKS_HANDOFFS]: asValue(createHandoffService()),
    [SESSION_POLICY_TOKEN]: asFunction(() => createSessionPolicy(container)).scoped(),
    [CLUB_TITLE_TOKEN]: asFunction(() => createClubTitleHook(container)).scoped(),
  })
}
