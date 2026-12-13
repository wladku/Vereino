import type { ModuleInfo } from '@open-mercato/shared/modules/registry'

// Stub of the Enterprise module `grant_settlement` (#1567): the private package `@vereino/enterprise` ships the real module;
// this fixture only lets the public `enterprise-overlay` CI job resolve the id that `src/modules.ts` registers inside its
// `enterprise-switch` block. It has no entities, routes, pages or features.
export const metadata: ModuleInfo = {
  name: 'grant_settlement',
  title: 'Vereino Enterprise grant settlement (stub)',
  version: '0.1.0',
  description: 'Stub of the Enterprise grant settlement module. Test fixture only.',
  author: 'Vereino',
  license: 'AGPL-3.0-only',
}
