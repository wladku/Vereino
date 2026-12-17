import type { AppContainer } from '@open-mercato/shared/lib/di/container'
import { declareClubJobs, registerClubDataContributor } from '@/modules/foundation'
import { WEB_PUSH_CLUB_JOBS } from './lib/club-jobs'
import { WEB_PUSH_CLUB_TABLES } from './lib/club-tables'

/**
 * `web_push` (web push spec phase 1, #1123): the two club jobs (the sweep of waiting rows, the daily cleanup) and the
 * club offboarding contributor of its three tables.
 *
 * The push allow-list registration seam (#1700, D-067 PC-3): another module adds a notification type to the
 * allow-list from its own `di.ts` with `registerPushAllowListEntry` (`services/allow-list.ts`), or registers the same
 * `RegisteredAllowListEntry` value under `web_push.allowList.<type>` itself. The entry picks one of the closed
 * categories, names its closed parameter list, `sessionChange` and `topic`, and keeps its template text in its own
 * catalogue; the outbox resolves built-in entries first and skips an invalid registered one.
 */
export function register(container: AppContainer) {
  declareClubJobs(WEB_PUSH_CLUB_JOBS)
  registerClubDataContributor(container, 'web_push', WEB_PUSH_CLUB_TABLES)
}
