import type { InjectionWidgetModule } from '@open-mercato/shared/modules/widgets/injection'
import ClubGroupContactsWidget, { type ClubGroupContactsContext } from './widget.client'

/**
 * The consenting guardians' contacts on `groups`' page `/club/groups/[id]` (#1801), on the spot
 * `vereino:club:group:actions`, so `groups` never imports `activities`. Shown to a coach of the group only.
 */
const widget: InjectionWidgetModule<ClubGroupContactsContext, Record<string, unknown>> = {
  metadata: {
    id: 'activities.injection.club-group-contacts',
    title: 'Group: guardians’ contacts',
    description: 'The phone and e-mail of the guardians of the group’s children who share them with the coaches.',
    features: ['activities.coach'],
    priority: 100,
    enabled: true,
  },
  Widget: ClubGroupContactsWidget,
}

export default widget
