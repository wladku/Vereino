import type { ModuleInfo } from '@open-mercato/shared/modules/registry'

export const metadata: ModuleInfo = {
  name: 'duties',
  title: 'Volunteer duties',
  version: '0.1.0',
  description:
    'Volunteer duty sign-up (volunteer duty spec phase 1, #1126): a club switches duties on, staff put duty slots on a session, the guardians and adult participants of the session sign up with one tap and withdraw until the cut-off, coordinators release late volunteers and see phones through a logged action; templates and the member duties page (phase 2, #1127); swap requests, reminders, the unfilled view and help requests (phase 3, #1128).',
  author: 'Vereino',
  license: 'AGPL-3.0-only',
  // VD-D01: names, guardianships and contacts from `people`, rosters and groups from `groups`; sessions come from
  // `activities` through its optional DI contract `activities.occurrenceFacts`; the club's zone from `club_core`.
  requires: ['club_core', 'people', 'groups'],
}
