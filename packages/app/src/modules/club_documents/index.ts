import type { ModuleInfo } from '@open-mercato/shared/modules/registry'

export const metadata: ModuleInfo = {
  name: 'club_documents',
  title: 'Club documents',
  description:
    'Participation declarations confirmed in the app (participation declarations spec, D-066; phase 1, #1697): the club keeps documents (membership declaration, rules, term participation) as versioned texts for the club, a section or a group; a guardian or an adult member reads and confirms one on the phone; an append-only log keeps who confirmed which version and when; the administrator sees who is missing and prints confirmations and blank versions.',
  version: '0.1.0',
  author: 'Vereino',
  license: 'AGPL-3.0-only',
  // Names, birth dates and guardians from `people`, rosters and groups from `groups`, sections, the club's name and zone
  // from `club_core` — all through their DI services (DD-PD01).
  requires: ['club_core', 'people', 'groups'],
}
