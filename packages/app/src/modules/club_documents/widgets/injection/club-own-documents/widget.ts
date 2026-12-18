import type { InjectionWidgetModule } from '@open-mercato/shared/modules/widgets/injection'
import ClubOwnDocumentsWidget from './widget.client'

/** The member's own "Documents" on `/club/profile` (participation declarations spec REQ-PD08, J-PD03; #1697). */
const widget: InjectionWidgetModule<Record<string, unknown>, Record<string, unknown>> = {
  metadata: {
    id: 'club_documents.injection.club-own-documents',
    title: 'Member pages: own documents',
    description: 'The club documents that apply to the member themself.',
    features: ['club_documents.confirm'],
    priority: 120,
    enabled: true,
  },
  Widget: ClubOwnDocumentsWidget,
}

export default widget
