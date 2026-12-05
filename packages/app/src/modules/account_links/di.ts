import { asFunction, asValue } from 'awilix'
import type { AppContainer } from '@open-mercato/shared/lib/di/container'
import {
  CLUB_TITLE_TOKEN,
  SESSION_POLICY_TOKEN,
  SOCIAL_SIGN_IN_TOKEN,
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
import { createSocialSignIn } from './services/social-sign-in'

/**
 * `account_links` (guardian account spec phase 1, #1139): the handoff code service, the strictest-role hook
 * `foundation.sessionPolicy` (DD-GA07), the daily cleanup club job, the club offboarding contributor of its tables and
 * the club deletion's part in other clubs (BR-GA11); phase 2 (#1140) adds the social sign-in mapping
 * `account_links.socialSignIn`, and phase 5 (#1143, DD-GA12) the club name in linked people's notification titles
 * `foundation.clubTitle`. The hooks are registered whatever `VEREINO_ACCOUNT_LINKS` says: rows linked while the switch
 * was on keep the stricter rule and the club names after it is turned off.
 */
export function register(container: AppContainer) {
  declareClubJobs(ACCOUNT_LINKS_CLUB_JOBS)
  registerClubDataContributor(container, 'account_links', ACCOUNT_LINKS_CLUB_TABLES)
  registerClubDeleteBeyondTenant(container, accountLinksClubDeletion)
  container.register({
    [ACCOUNT_LINKS_HANDOFFS]: asValue(createHandoffService()),
    [SESSION_POLICY_TOKEN]: asFunction(() => createSessionPolicy(container)).scoped(),
    // Phase 2 (#1140): social sign-in at a linked club's address; it answers nothing while the switch is off.
    [SOCIAL_SIGN_IN_TOKEN]: asFunction(() => createSocialSignIn(container)).scoped(),
    [CLUB_TITLE_TOKEN]: asFunction(() => createClubTitleHook(container)).scoped(),
  })
}
