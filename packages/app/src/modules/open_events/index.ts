import type { ModuleInfo } from '@open-mercato/shared/modules/registry'

export const metadata: ModuleInfo = {
  name: 'open_events',
  title: 'Open events',
  version: '0.1.0',
  description:
    'Open tournaments and camps (open tournaments spec, D-052; phase 1, #1111): sign-up settings, categories by birth year, places, fees, partner clubs and the deadline of a public club event, shown on its public page.',
  author: 'Vereino',
  license: 'AGPL-3.0-only',
  // Open tournaments spec DD-OE01: the club event from `activities` (`activities.clubEventFacts`), the club, its
  // settings, institutions and public slug lookup from `club_core`, the organisers' roles and names from `people`.
  requires: ['activities', 'club_core', 'people'],
}
