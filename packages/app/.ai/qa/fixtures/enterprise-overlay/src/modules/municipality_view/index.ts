import type { ModuleInfo } from '@open-mercato/shared/modules/registry'

// Stub of the Enterprise module `municipality_view` (D-070, epic #1840; #1892): the private package `@vereino/enterprise`
// ships the real module; this fixture only lets the public `enterprise-overlay` CI job resolve the id that
// `src/modules.ts` registers inside its `enterprise-switch` block. It has no entities, routes, pages or features.
export const metadata: ModuleInfo = {
  name: 'municipality_view',
  title: 'Vereino Enterprise municipality view (stub)',
  version: '0.1.0',
  description: 'Stub of the Enterprise municipality_view module. Test fixture only.',
  author: 'Vereino',
  license: 'FSL-1.1-ALv2',
}
