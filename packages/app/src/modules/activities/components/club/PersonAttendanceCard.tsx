'use client'
// The "Attendance" card of a person's member page (E51, D-068; spec J-ST04, REQ-ST06, REQ-ST07; phase 3, #1707): per
// group of the person, this month, last month and the season with the excused share, and the sessions missed this
// month (excused ones marked). Never a group number, another child, a rank or the fading flag — the route's answer has
// none. Mounted by the `activities` widgets on `people`'s ward page and profile, so `people` never imports
// `activities`. Before its first read it checks `activities.attendance.declare` (the route's feature), so a caller
// without it sees nothing and no refused call; the route's 404 (not the caller nor their ward) hides the card
// (lesson `club-spot-widgets-hide-themselves-when-refused`).
import type * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { Button } from '@open-mercato/ui/primitives/button'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { MemberSkeleton } from '@vereino/ui'
import type { PersonAttendanceView, PersonGroupAttendance } from '../../services/attendance-stats'
import { OWN_FORBIDDEN_STATE } from '../client-helpers'
import { useMayDeclare } from './AbsenceNoticesSection'
import { PERIODS, PERIOD_LABEL, Rate, useSessionTime, type Translate } from './AttendanceRate'
import { personAttendanceStatsApi } from './attendance-stats-client'

type Answer = { status: 'ok'; view: PersonAttendanceView } | { status: 'hidden' }

function usePersonAttendanceStats(personId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['activities-attendance-stats-person', personId],
    enabled,
    queryFn: async (): Promise<Answer> => {
      const call = await apiCall<PersonAttendanceView>(personAttendanceStatsApi(personId), OWN_FORBIDDEN_STATE)
      if (call.status === 403 || call.status === 404) return { status: 'hidden' }
      if (!call.ok || !call.result) throw new Error(String(call.status))
      return { status: 'ok', view: call.result }
    },
  })
}

function GroupBlock({ group, t, testId }: { group: PersonGroupAttendance; t: Translate; testId: string }) {
  const time = useSessionTime()
  const headingId = `${testId}-${group.groupId}`
  return (
    <li
      className="flex flex-col gap-2 border-t pt-3 first:border-t-0 first:pt-0"
      data-testid="attendance-person-group"
      data-group-id={group.groupId}
      aria-labelledby={headingId}
    >
      <h3 id={headingId} className="font-medium">
        {group.groupName}
      </h3>
      <dl className="grid grid-cols-1 gap-1 text-sm sm:grid-cols-3">
        {PERIODS.map((key) => (
          <div key={key} className="flex flex-col">
            <dt className="text-muted-foreground text-xs">{t(PERIOD_LABEL[key])}</dt>
            <dd>
              <Rate block={group[key]} t={t} testId={`attendance-person-${key}`} />
            </dd>
          </div>
        ))}
      </dl>
      {group.season.counted === 0 ? (
        <p className="text-muted-foreground text-sm" data-testid="attendance-person-empty">
          {t('activities.attendanceStats.person.empty')}
        </p>
      ) : (
        <>
          <p className="text-sm font-medium" data-testid="attendance-person-missed-count">
            {t('activities.attendanceStats.missedThisMonth', { count: group.missedThisMonth.length })}
          </p>
          {group.missedThisMonth.length > 0 ? (
            <ul className="text-muted-foreground flex flex-col gap-1 text-sm" data-testid="attendance-person-missed">
              {group.missedThisMonth.map((missed) => (
                <li key={missed.occurrenceId}>
                  {time(missed.startAt)}
                  {missed.excused ? ` · ${t('activities.attendanceStats.excused')}` : ''}
                </li>
              ))}
            </ul>
          ) : null}
        </>
      )}
    </li>
  )
}

/**
 * The card. `hideWhenEmpty` (the profile's own card) renders nothing for a person without a group in the season; the
 * ward page shows the empty state instead.
 */
export function PersonAttendanceCard({
  personId,
  testId,
  hideWhenEmpty = false,
}: {
  personId: string
  testId: string
  hideWhenEmpty?: boolean
}) {
  const t = useT() as Translate
  const mayDeclare = useMayDeclare()
  const query = usePersonAttendanceStats(personId, mayDeclare === true)
  if (mayDeclare !== true) return null
  if (query.data?.status === 'hidden') return null
  if (hideWhenEmpty && query.data?.status === 'ok' && query.data.view.groups.length === 0) return null
  const headingId = `${testId}-title`

  let body: React.ReactNode
  if (query.data === undefined && query.isFetching) {
    body = <MemberSkeleton shape="rows" count={2} label={t('activities.attendanceStats.loading')} />
  } else if (query.data === undefined) {
    body = (
      <div role="alert" className="flex flex-col items-start gap-2">
        <p className="text-destructive text-sm">{t('activities.attendanceStats.errors.load')}</p>
        <Button type="button" variant="outline" className="min-h-11" onClick={() => void query.refetch()}>
          {t('activities.club.actions.retry')}
        </Button>
      </div>
    )
  } else if (query.data.status === 'ok' && query.data.view.groups.length > 0) {
    body = (
      <ul className="flex flex-col gap-3">
        {query.data.view.groups.map((group) => (
          <GroupBlock key={group.groupId} group={group} t={t} testId={testId} />
        ))}
      </ul>
    )
  } else {
    body = (
      <p className="text-muted-foreground text-sm" data-testid="attendance-person-empty">
        {t('activities.attendanceStats.person.empty')}
      </p>
    )
  }
  return (
    <section
      aria-labelledby={headingId}
      className="bg-card flex flex-col gap-3 rounded-lg border p-4"
      data-testid={testId}
    >
      <h2 id={headingId} className="text-lg font-semibold">
        {t('activities.attendanceStats.title')}
      </h2>
      {body}
    </section>
  )
}
