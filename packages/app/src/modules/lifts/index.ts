import type { ModuleInfo } from '@open-mercato/shared/modules/registry'

export const metadata: ModuleInfo = {
  name: 'lifts',
  title: 'Parent lifts',
  version: '0.1.0',
  description:
    "Parent lifts to sessions (parent lifts spec phase 1, #922): a club switches lifts on, families join with a consent, drivers offer seats per session and direction, guardians ask for seats for their children, a lift exists only after two-sided acceptance, and the two sides of an agreed lift see each other's phone.",
  author: 'Vereino',
  license: 'AGPL-3.0-only',
  // LF-D01: the club switch from `club_core`, consents, guardianships, names and phones from `people`, the roster from
  // `groups`; sessions come from `activities` through its optional DI contract `activities.occurrenceFacts`.
  requires: ['club_core', 'people', 'groups'],
}
