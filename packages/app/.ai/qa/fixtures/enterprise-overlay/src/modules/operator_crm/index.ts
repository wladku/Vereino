import type { ModuleInfo } from '@open-mercato/shared/modules/registry'

// Stub of the Enterprise module `operator_crm` (D-063, #1739; #1822): the private package `@vereino/enterprise` ships
// the real module; this fixture only lets the public `enterprise-overlay` CI job resolve the id that `src/modules.ts`
// registers inside its `enterprise-switch` block. It has no entities, routes, pages or features.
export const metadata: ModuleInfo = {
  name: 'operator_crm',
  title: 'Vereino Enterprise operator CRM (stub)',
  version: '0.1.0',
  description: 'Stub of the Enterprise operator_crm module. Test fixture only.',
  author: 'Vereino',
  license: 'AGPL-3.0-only',
}
