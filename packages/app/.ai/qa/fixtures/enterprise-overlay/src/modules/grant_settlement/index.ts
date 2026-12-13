import type { ModuleInfo } from '@open-mercato/shared/modules/registry'

// Public CI fixture placeholder: the overlay build registers every id of the `enterprise-switch` block in
// `src/modules.ts`; the module itself lives only in the private package.
export const metadata: ModuleInfo = {
  name: 'grant_settlement',
  title: 'Grant settlement',
  version: '0.1.0',
  description: 'Placeholder of a private Vereino Enterprise module. Test fixture only.',
  author: 'Vereino',
  license: 'AGPL-3.0-only',
}
