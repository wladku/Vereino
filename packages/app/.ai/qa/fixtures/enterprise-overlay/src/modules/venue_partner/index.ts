import type { ModuleInfo } from '@open-mercato/shared/modules/registry'

// Stub of the Enterprise module `venue_partner` (#2123): the private package `@vereino/enterprise` ships the real
// module; this fixture only lets the public `enterprise-overlay` CI job resolve the id that `src/modules.ts` registers
// inside its `enterprise-switch` block. It has no entities, routes, pages or features.
export const metadata: ModuleInfo = {
  name: 'venue_partner',
  title: 'Vereino Enterprise venue partner (stub)',
  version: '0.1.0',
  description: 'Stub of the Enterprise venue_partner module. Test fixture only.',
  author: 'Vereino',
  license: 'FSL-1.1-ALv2',
}
