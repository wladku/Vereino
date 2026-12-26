import type { InjectionWidgetModule } from '@open-mercato/shared/modules/widgets/injection'
import AddExternalPlaceWidget, { type AddExternalPlaceContext } from './widget.client'

/**
 * "Add place" of the panel's club event form (club events spec REQ-T06, B-T2; #378): a missing venue added as an
 * external place, selected in the form's place picker. The phone form (`/club/club-events/*`) draws it too, and Open
 * Mercato 0.11.0 hides a widget with `metadata.features` on a page without an ACL source (`/club` has none; #1930), so
 * it declares none: both forms need `activities.manage` (coordinators and the club administrator, who also hold
 * `club_core.places.add_external`), and `POST /api/club_core/places/external` still requires that feature.
 */
const widget: InjectionWidgetModule<AddExternalPlaceContext, Record<string, unknown>> = {
  metadata: {
    id: 'club_core.injection.add-external-place',
    title: 'Club event form: add an external place',
    description: 'The "Add place" dialog the club event form opens from its place picker.',
    priority: 100,
    enabled: true,
  },
  Widget: AddExternalPlaceWidget,
}

export default widget
