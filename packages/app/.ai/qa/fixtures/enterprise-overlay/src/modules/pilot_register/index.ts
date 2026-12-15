import type { ModuleInfo } from '@open-mercato/shared/modules/registry'

// Stub of the Enterprise module `pilot_register` (#1601, D-063 point 4): the private package `@vereino/enterprise` ships
// the real module; this fixture only lets the public `enterprise-overlay` CI job resolve the id that `src/modules.ts`
// registers inside its `enterprise-switch` block instead of the public module. It has no entities, routes, pages or
// features.
export const metadata: ModuleInfo = {
  name: 'pilot_register',
  title: 'Vereino Enterprise pilot register (stub)',
  version: '0.1.0',
  description: 'Stub of the Enterprise pilot register module. Test fixture only.',
  author: 'Vereino',
  license: 'AGPL-3.0-only',
}
