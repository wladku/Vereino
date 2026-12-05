'use client'
// "I already have an account in another club" on `people`'s invitation page (spot `vereino:club:invitation:actions`;
// guardian account spec J-GA01; #1139). The spot context carries the invitation's raw token, used on this club's
// address only.
import type { InjectionWidgetComponentProps } from '@open-mercato/shared/modules/widgets/injection'
import { InvitationLinkAction } from '../../../components/club/InvitationLinkAction'

export type InvitationLinkContext = { token?: string }

export default function InvitationLinkWidget({
  context,
}: InjectionWidgetComponentProps<InvitationLinkContext, Record<string, unknown>>) {
  return <InvitationLinkAction token={typeof context.token === 'string' ? context.token : ''} />
}
