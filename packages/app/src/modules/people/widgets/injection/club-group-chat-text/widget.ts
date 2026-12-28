import type { InjectionWidgetModule } from '@open-mercato/shared/modules/widgets/injection'
import ClubGroupChatTextWidget from './widget.client'

/**
 * "Copy text for the group chat" (#2052, gap analysis round 3 P33) on `groups`' page `/club/groups/[id]`, on the spot
 * `vereino:club:group:actions`, so `groups` never imports `people`. Shown to a reader who shares invitation links
 * (`people.invitations.share`, read from the member bar's feature check, never a refused call): a coach, a coordinator.
 * The text names the club and carries no link, code or personal data (D-044).
 */
const widget: InjectionWidgetModule<Record<string, unknown>, Record<string, unknown>> = {
  metadata: {
    id: 'people.injection.club-group-chat-text',
    title: 'Group: text for the group chat',
    description: 'A text for the families’ group chat that says the club now uses the app, with no link.',
    priority: 90,
    enabled: true,
  },
  Widget: ClubGroupChatTextWidget,
}

export default widget
