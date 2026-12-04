import type { InjectionWidgetModule } from '@open-mercato/shared/modules/widgets/injection'
import InvitationLinkWidget, { type InvitationLinkContext } from './widget.client'

/**
 * "I already have an account in another club" on the sessionless invitation page (guardian account spec J-GA01;
 * #1139): no feature, since the person is not signed in at this club; hidden while account links are off.
 */
const widget: InjectionWidgetModule<InvitationLinkContext, Record<string, unknown>> = {
  metadata: {
    id: 'account_links.injection.invitation-link',
    title: 'Link to an account in another club',
    description: 'Offer a guardian who already has an account in another club to link the invitation to it.',
    priority: 100,
    enabled: true,
  },
  Widget: InvitationLinkWidget,
}

export default widget
