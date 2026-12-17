import type { InjectionWidgetModule } from '@open-mercato/shared/modules/widgets/injection'
import ClubGroupDocumentsWidget, { type ClubGroupDocumentsContext } from './widget.client'

/**
 * The link "Documents" to a group's confirmation status (participation declarations spec J-PD04, REQ-PD06; phase 2,
 * #1698) on the spot `vereino:club:group:actions` of `groups`' page `/club/groups/[id]`, so `groups` never imports
 * `club_documents`.
 */
const widget: InjectionWidgetModule<ClubGroupDocumentsContext, Record<string, unknown>> = {
  metadata: {
    id: 'club_documents.injection.club-group-documents',
    title: 'Group: documents',
    description: 'The link to who in the group has confirmed the club documents.',
    features: ['club_documents.status'],
    priority: 110,
    enabled: true,
  },
  Widget: ClubGroupDocumentsWidget,
}

export default widget
