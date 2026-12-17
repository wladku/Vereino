import type { InjectionWidgetModule } from '@open-mercato/shared/modules/widgets/injection'
import ClubWardDocumentsWidget, { type ClubWardDocumentsContext } from './widget.client'

/** "Documents" of a ward on `/club/wards/[personId]` (participation declarations spec REQ-PD08, J-PD06; #1697). */
const widget: InjectionWidgetModule<ClubWardDocumentsContext, Record<string, unknown>> = {
  metadata: {
    id: 'club_documents.injection.club-ward-documents',
    title: 'Member pages: a ward’s documents',
    description: 'The club documents of a ward: confirmed with a download, or awaiting confirmation.',
    features: ['club_documents.confirm'],
    priority: 100,
    enabled: true,
  },
  Widget: ClubWardDocumentsWidget,
}

export default widget
