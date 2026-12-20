'use client'
// #1803: a staff user who leads no group (a club administrator without a coach or coordinator grant) sees an empty Today
// tile and an empty calendar, although the club has sessions. This notice says that those views show only the user's own
// sessions and, for a user who may read them, links to the club-wide sessions list of the panel.
import * as React from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { grantsFeature } from '@vereino/ui'

const VIEW_FEATURE = 'activities.view'
/** The panel's list of every session of the club. */
export const CLUB_SESSIONS_HREF = '/backend/activities/occurrences'

function useReadsClubSessions(): boolean {
  const query = useQuery({
    queryKey: ['feature-check', VIEW_FEATURE],
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const call = await apiCall<{ granted?: unknown[] }>('/api/auth/feature-check', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ features: [VIEW_FEATURE] }),
      })
      return call.ok && Array.isArray(call.result?.granted) ? call.result.granted.map(String) : []
    },
  })
  return grantsFeature(query.data ?? [], VIEW_FEATURE)
}

/** `muted` for a line inside a tile; plain text inside a `Notice`, whose own colours keep the contrast. */
export function NoGroupNotice({ testId, muted = false }: { testId: string; muted?: boolean }) {
  const t = useT()
  const readsClubSessions = useReadsClubSessions()
  return (
    <div className="flex flex-col items-start gap-1" data-testid={testId}>
      <p className={muted ? 'text-muted-foreground text-sm' : 'text-sm'}>{t('activities.club.noGroup.text')}</p>
      {readsClubSessions ? (
        <Link
          href={CLUB_SESSIONS_HREF}
          className="text-primary inline-flex min-h-11 items-center text-sm underline"
          data-testid={`${testId}-link`}
        >
          {t('activities.club.noGroup.link')}
        </Link>
      ) : null}
    </div>
  )
}
