import type { ModuleSetupConfig } from '@open-mercato/shared/modules/setup'
import { enterpriseFeatures } from '@/modules/foundation'
import { ENTERPRISE_DEMO_FEATURE } from './index'

// The club administrator and the platform admin see the demo page; the licence still has to switch it on.
// The setup imports the public foundation helpers as `@/modules/foundation`, as a real Enterprise module does: the CLI
// loads it with plain Node (`yarn mercato init`, `auth sync-role-acls`, `server start`), which resolves `@/` only
// through `packages/app/scripts/vereino-cli-module-hooks.mjs` (#1629; `yarn test:cli-smoke:vereino`).
export const setup: ModuleSetupConfig = {
  defaultRoleFeatures: {
    superadmin: ['enterprise_demo.*'],
    admin: ['enterprise_demo.*'],
  },
  async seedDefaults({ tenantId }) {
    // Read only: the licence state of the new club, so the gate itself is loaded in the CLI process too.
    enterpriseFeatures.statusOf({ tenantId }, ENTERPRISE_DEMO_FEATURE)
  },
}

export default setup
