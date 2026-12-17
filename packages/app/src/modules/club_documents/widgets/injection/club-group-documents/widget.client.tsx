'use client'
// "Documents" on `groups`' page `/club/groups/[id]` (participation declarations spec J-PD04 step 1, *UI* row "group
// page link"; phase 2, #1698): a link to `/club/documents/status?groupId=`. It checks `club_documents.status` with
// `POST /api/auth/feature-check` before showing anything and makes no documents read at all, so a guardian on the
// group page sees nothing and no refused call (lesson `club-spot-widgets-hide-themselves-when-refused`).
import * as React from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import type { InjectionWidgetComponentProps } from '@open-mercato/shared/modules/widgets/injection'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { holdsFeature } from '../../../components/member/documents-client'
import { STATUS_FEATURE, STATUS_FEATURE_QUERY_KEY, groupStatusHref } from '../../../components/member/staff-client'

export type ClubGroupDocumentsContext = { groupId?: unknown }

export default function ClubGroupDocumentsWidget({
  context,
}: InjectionWidgetComponentProps<ClubGroupDocumentsContext, Record<string, unknown>>) {
  const t = useT()
  const groupId = typeof context.groupId === 'string' && context.groupId ? context.groupId : null
  const feature = useQuery({
    queryKey: [STATUS_FEATURE_QUERY_KEY],
    queryFn: () => holdsFeature(STATUS_FEATURE),
    staleTime: 5 * 60 * 1000,
    retry: false,
  })
  if (!groupId || feature.data !== true) return null
  return (
    <Link
      href={groupStatusHref(groupId)}
      className="text-primary inline-flex min-h-11 items-center self-start text-sm underline"
      data-testid="club-group-documents"
    >
      {t('club_documents.groupLink.label')}
    </Link>
  )
}
