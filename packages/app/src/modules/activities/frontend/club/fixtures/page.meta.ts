import type { PageMetadata } from '@open-mercato/shared/modules/registry'

/**
 * `/club/fixtures` — Import fixtures (fixture import spec phase 1, #1853): the section coordinator of a team or the club
 * administrator (`activities.manage`, DD-FI10). The routes check the team's section on top of the feature.
 */
export const metadata: PageMetadata = {
  requireAuth: true,
  requireFeatures: ['activities.manage'],
  title: 'Import fixtures',
  titleKey: 'activities.fixtures.title',
}

export default metadata
