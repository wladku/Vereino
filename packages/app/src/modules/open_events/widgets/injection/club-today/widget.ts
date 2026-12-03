import type { InjectionWidgetModule } from '@open-mercato/shared/modules/widgets/injection'
import OpenEventsTodayTileWidget from './widget.client'

/**
 * The "Open events" tile of `/club` (open tournaments spec M-OE1, REQ-OE07; #1112) on the spot
 * `vereino:club:today:sections` of `people`'s Today page: the new and waiting entries of the club events the caller
 * organises, linking to `/club/open-events`; hidden while nothing waits.
 */
const widget: InjectionWidgetModule<Record<string, unknown>, Record<string, unknown>> = {
  metadata: {
    id: 'open_events.injection.club-today',
    title: 'Today: open event entries',
    description: 'The new and waiting entries of the club events the user organises.',
    features: ['open_events.entries.manage'],
    priority: 90,
    enabled: true,
  },
  Widget: OpenEventsTodayTileWidget,
}

export default widget
