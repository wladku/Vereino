import type { ModuleInfo } from '@open-mercato/shared/modules/registry'

export const metadata: ModuleInfo = {
  name: 'account_links',
  title: 'Account links',
  version: '0.1.0',
  description:
    'One guardian account across several clubs (guardian account spec, D-054; phase 1, #1139): a second club linked through its personal invitation, the club switcher and the strictest-role session rule. Each club keeps its own user; the membership rows tie them together with an opaque account id.',
  author: 'Vereino',
  license: 'AGPL-3.0-only',
  // Guardian account spec *Reuse and Ownership Map*: invitations and the member's first name from `people`, each
  // club's address, name and colour from `club_core`, both through DI (`hasRegistration`), never imported.
  requires: ['club_core', 'people'],
}
