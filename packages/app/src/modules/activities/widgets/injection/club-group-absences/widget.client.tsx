'use client'
// "Absences (N open)" on `groups`' page `/club/groups/[id]` (absence notices spec J-AN03; #1421). Before its read it
// checks `activities.coach` (the page's feature), and the read itself resolves a 403 (a group the caller does not run)
// to nothing, so neither a refused call nor the platform's "Access denied" toast reaches the page (lessons
// `club-spot-widgets-hide-themselves-when-refused`, `query-error-with-403-status-raises-platform-toast`).
import * as React from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import type { InjectionWidgetComponentProps } from '@open-mercato/shared/modules/widgets/injection'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { groupAbsencesHref, useGroupAbsences } from '../../../components/club/absence-notice-client'

export type ClubGroupAbsencesContext = { groupId?: unknown }

const COACH_FEATURE = 'activities.coach'

function useMayCoach(): boolean {
  const query = useQuery({
    queryKey: ['feature-check', COACH_FEATURE],
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const call = await apiCall<{ granted?: unknown[] }>('/api/auth/feature-check', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ features: [COACH_FEATURE] }),
      })
      const granted = call.ok && Array.isArray(call.result?.granted) ? call.result.granted.map(String) : []
      return granted.some((entry) => entry === '*' || entry === COACH_FEATURE || entry === 'activities.*')
    },
  })
  return query.data === true
}

export default function ClubGroupAbsencesWidget({
  context,
}: InjectionWidgetComponentProps<ClubGroupAbsencesContext, Record<string, unknown>>) {
  const t = useT()
  const groupId = typeof context.groupId === 'string' && context.groupId ? context.groupId : null
  const mayCoach = useMayCoach()
  const query = useGroupAbsences(groupId, 1, mayCoach)
  if (!groupId || !mayCoach || !query.data) return null
  return (
    <Link
      href={groupAbsencesHref(groupId)}
      className="text-primary inline-flex min-h-11 items-center self-start text-sm underline"
      data-testid="club-group-absences"
    >
      {t('activities.absenceNotices.group.link', { count: query.data.total })}
    </Link>
  )
}
