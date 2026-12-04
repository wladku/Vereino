import type { InjectionWidgetModule } from '@open-mercato/shared/modules/widgets/injection'
import EventSignupWidget, { type EventSignupContext } from './widget.client'

/**
 * P-OE1 (open tournaments spec; #1111): the sign-up block of the public club event page
 * `/p/[clubSlug]/events/[eventSlug]` on the spot `vereino:public:event:actions` of `club_core`, shown while the event
 * has sign-up switched on. The page is public: no features.
 */
const widget: InjectionWidgetModule<EventSignupContext, Record<string, unknown>> = {
  metadata: {
    id: 'open_events.injection.event-signup',
    title: 'Public club event: sign-up',
    description: 'Whether sign-up is open, its deadline and the categories with their birth years and fees.',
    priority: 100,
    enabled: true,
  },
  Widget: EventSignupWidget,
}

export default widget
