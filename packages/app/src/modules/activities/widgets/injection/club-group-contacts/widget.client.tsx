'use client'
// "Guardians' contacts" on `groups`' page `/club/groups/[id]` (#1801): the roster is where a coach looks for a parent's
// phone. The page passes the group read's acting role (`coach` first, so a coach of the group always reads as `coach`),
// and the widget renders only for it: a coordinator or an administrator who does not coach the group sees nothing and
// no call is made. The contacts are read only when the coach taps "Show" — each read is recorded — and a 403 resolves
// to a message, never the platform's "Access denied" toast (lessons `club-spot-widgets-hide-themselves-when-refused`,
// `query-error-with-403-status-raises-platform-toast`).
import * as React from 'react'
import type { InjectionWidgetComponentProps } from '@open-mercato/shared/modules/widgets/injection'
import { GuardianContacts } from '../../../components/club/GuardianContacts'

export type ClubGroupContactsContext = { groupId?: unknown; actingRole?: unknown }

export default function ClubGroupContactsWidget({
  context,
}: InjectionWidgetComponentProps<ClubGroupContactsContext, Record<string, unknown>>) {
  const groupId = typeof context.groupId === 'string' && context.groupId ? context.groupId : null
  if (!groupId || context.actingRole !== 'coach') return null
  return <GuardianContacts source={{ kind: 'group', id: groupId }} />
}
