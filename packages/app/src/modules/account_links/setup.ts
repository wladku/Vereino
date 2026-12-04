import type { ModuleSetupConfig } from '@open-mercato/shared/modules/setup'
import { setUpClubJob } from '@/modules/foundation'

/**
 * `account_links` (guardian account spec phase 1, #1139) gives each club the daily `account_links:cleanup` job state
 * (idempotent). Its ACL feature `account_links.use` is seeded on `vereino_member` by the role catalogue `people` seeds
 * (`@vereino/core` `roleCatalogue`).
 */
export const setup: ModuleSetupConfig = {
  async seedDefaults({ container, tenantId, organizationId }) {
    await setUpClubJob(container, { tenantId, organizationId }, 'account_links:cleanup')
  },
}

export default setup
