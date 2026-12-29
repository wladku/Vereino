'use client'
// "Copy text for the group chat" (#2052) on the spot `vereino:club:group:actions` of `/club/groups/[id]`: only for a
// reader holding `people.invitations.share` (the member bar's one feature check per session), like "Invite families".
import * as React from 'react'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { useMemberNavFeatures } from '@vereino/ui'
import { GroupChatAnnouncement } from '../../../components/club/GroupChatAnnouncement'

export default function ClubGroupChatTextWidget() {
  const features = useMemberNavFeatures(apiCall)
  if (features?.includes('people.invitations.share') !== true) return null
  return <GroupChatAnnouncement />
}
