import type { InjectionWidgetModule } from '@open-mercato/shared/modules/widgets/injection'
import ClubTodayDocumentsWidget from './widget.client'

/**
 * The "Documents to confirm" card of `/club` (participation declarations spec REQ-PD03; #1697) on the spot
 * `vereino:club:today:sections`; hidden at 0, when refused and on an error.
 */
const widget: InjectionWidgetModule<Record<string, unknown>, Record<string, unknown>> = {
  metadata: {
    id: 'club_documents.injection.club-today',
    title: 'Today: documents to confirm',
    description: 'How many club documents await the member’s confirmation.',
    features: ['club_documents.confirm'],
    priority: 95,
    enabled: true,
  },
  Widget: ClubTodayDocumentsWidget,
}

export default widget
