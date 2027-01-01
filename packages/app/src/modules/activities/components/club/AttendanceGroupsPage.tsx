'use client'
// `/club/attendance` — the caller's groups with their attendance on the phone (E51, D-068; spec J-ST03, REQ-ST05;
// phase 2, #1706): every group of the club for the administrator (with a section filter), the groups of their sections
// for a coordinator and a coach's own groups, each with this month, the season and the trainings not settled, sorted by
// section then name; a group opens its view `/club/attendance/groups/[groupId]`. The read is
// `GET /api/activities/attendance-stats/groups`; its 403 (no report feature), 404 (a section outside the reach) and
// 422 (too many groups: pick a section) become the page's own states and never reach react-query as errors (lesson
// `query-error-with-403-status-raises-platform-toast`). Today links here (`activities.injection.club-attendance-link`).
import * as React from 'react'
import Link from 'next/link'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { Button } from '@open-mercato/ui/primitives/button'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { MemberSkeleton } from '@vereino/ui'
import type { GroupListView } from '../../services/attendance-stats'
import { OWN_FORBIDDEN_STATE } from '../client-helpers'
import { ActivitiesClubFrame } from './ActivitiesClubFrame'
import { groupAttendanceStatsHref } from './attendance-stats-client'
import { Rate, type Translate } from './AttendanceRate'

type Answer =
  | { status: 'ok'; view: GroupListView }
  | { status: 'forbidden' }
  | { status: 'not_found' }
  | { status: 'too_many'; sections: GroupListView['sections'] }

const PAGE_SIZE = 50

function useGroupList(sectionId: string, page: number) {
  return useQuery({
    queryKey: ['activities-attendance-stats-groups', sectionId, page],
    // The filter and the list stay while another section or page loads.
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<Answer> => {
      const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) })
      if (sectionId) params.set('sectionId', sectionId)
      const call = await apiCall<GroupListView>(
        `/api/activities/attendance-stats/groups?${params.toString()}`,
        OWN_FORBIDDEN_STATE,
      )
      if (call.status === 403) return { status: 'forbidden' }
      if (call.status === 404 || call.status === 400) return { status: 'not_found' }
      if (call.status === 422) {
        const named = (call.result as { sections?: unknown } | null)?.sections
        return { status: 'too_many', sections: Array.isArray(named) ? (named as GroupListView['sections']) : [] }
      }
      if (!call.ok || !call.result) throw new Error(String(call.status))
      return { status: 'ok', view: call.result }
    },
  })
}

function GroupRow({ row, t }: { row: GroupListView['items'][number]; t: Translate }) {
  return (
    <li className="border-b last:border-b-0" data-testid="attendance-groups-row" data-group-id={row.groupId}>
      <Link
        href={groupAttendanceStatsHref(row.groupId)}
        className="hover:bg-accent focus-visible:focus-indicator flex min-h-11 flex-col gap-1 rounded-md px-2 py-3 outline-none"
      >
        <span className="flex flex-wrap items-baseline justify-between gap-x-2">
          <span className="refresh:font-heading refresh:text-lg refresh:font-extrabold font-semibold">
            {row.groupName}
          </span>
          <span className="text-muted-foreground text-xs">{row.sectionName}</span>
        </span>
        <span className="grid grid-cols-2 gap-2 text-sm">
          <span className="flex flex-col">
            <span className="text-muted-foreground text-xs">{t('activities.attendanceStats.periods.thisMonth')}</span>
            <Rate block={row.thisMonth} t={t} testId="attendance-groups-row-month" />
          </span>
          <span className="flex flex-col">
            <span className="text-muted-foreground text-xs">{t('activities.attendanceStats.periods.season')}</span>
            <Rate block={row.season} t={t} testId="attendance-groups-row-season" />
          </span>
        </span>
        {row.unsettledCount > 0 ? (
          <span className="text-status-neutral-text text-sm" data-testid="attendance-groups-row-unsettled">
            {t('activities.attendanceStats.list.unsettled', { count: row.unsettledCount })}
          </span>
        ) : null}
      </Link>
    </li>
  )
}

function AttendanceGroups() {
  const t = useT() as Translate
  const id = React.useId()
  const [sectionId, setSectionId] = React.useState('')
  const [page, setPage] = React.useState(1)
  const query = useGroupList(sectionId, page)
  const answer = query.data
  // The sections offered by the filter: every answer names the caller's sections (a list, or the 422 asking for one).
  let sections: GroupListView['sections'] = []
  if (answer?.status === 'ok') sections = answer.view.sections
  else if (answer?.status === 'too_many') sections = answer.sections

  let body: React.ReactNode
  if (answer === undefined && query.isFetching) {
    body = <MemberSkeleton shape="rows" count={4} label={t('activities.attendanceStats.loading')} />
  } else if (answer === undefined) {
    body = (
      <div
        role="alert"
        className="refresh:rounded-card refresh:border refresh:bg-card refresh:p-4 flex flex-col items-start gap-2"
      >
        <p className="text-destructive text-sm">{t('activities.attendanceStats.errors.load')}</p>
        <Button type="button" variant="outline" className="min-h-11" onClick={() => void query.refetch()}>
          {t('activities.club.actions.retry')}
        </Button>
      </div>
    )
  } else if (answer.status === 'forbidden') {
    body = (
      <p
        className="text-muted-foreground refresh:rounded-card refresh:border refresh:bg-card refresh:p-4 text-sm"
        data-testid="attendance-groups-no-access"
      >
        {t('activities.attendanceStats.noAccess')}
      </p>
    )
  } else if (answer.status === 'not_found') {
    body = (
      <p
        className="text-muted-foreground refresh:rounded-card refresh:border refresh:bg-card refresh:p-4 text-sm"
        data-testid="attendance-groups-not-found"
      >
        {t('activities.attendanceStats.notFound')}
      </p>
    )
  } else if (answer.status === 'too_many') {
    body = (
      <p
        className="text-muted-foreground refresh:rounded-card refresh:border refresh:bg-card refresh:p-4 text-sm"
        role="status"
        data-testid="attendance-groups-too-many"
      >
        {t('activities.attendanceStats.list.tooMany')}
      </p>
    )
  } else if (answer.view.total === 0) {
    body = (
      <p
        className="text-muted-foreground refresh:rounded-card refresh:border refresh:bg-card refresh:p-4 text-sm"
        data-testid="attendance-groups-empty"
      >
        {t('activities.attendanceStats.list.empty')}
      </p>
    )
  } else {
    const { view } = answer
    body = (
      <>
        <p className="sr-only" aria-live="polite">
          {t('activities.attendanceStats.list.count', { count: view.total })}
        </p>
        <ul
          className="bg-card refresh:rounded-card flex flex-col rounded-lg border px-2"
          data-testid="attendance-groups-list"
        >
          {view.items.map((row) => (
            <GroupRow key={row.groupId} row={row} t={t} />
          ))}
        </ul>
        {view.totalPages > 1 ? (
          <nav
            className="flex flex-wrap items-center justify-between gap-2"
            aria-label={t('activities.attendanceStats.list.pageOf', { page: view.page, pages: view.totalPages })}
          >
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={view.page <= 1}
              onClick={() => {
                setPage((value) => Math.max(1, value - 1))
              }}
            >
              {t('activities.attendanceStats.list.previous')}
            </Button>
            <span className="text-muted-foreground text-sm">
              {t('activities.attendanceStats.list.pageOf', { page: view.page, pages: view.totalPages })}
            </span>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={view.page >= view.totalPages}
              onClick={() => {
                setPage((value) => value + 1)
              }}
            >
              {t('activities.attendanceStats.list.next')}
            </Button>
          </nav>
        ) : null}
      </>
    )
  }

  // The filter shows when the caller's groups span several sections, or when a section must be picked (422).
  const showFilter = sections.length > 1 || answer?.status === 'too_many' || sectionId !== ''
  return (
    <section className="flex flex-col gap-4" data-testid="attendance-groups">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold">{t('activities.attendanceStats.title')}</h1>
        <p className="text-muted-foreground text-sm">{t('activities.attendanceStats.list.description')}</p>
      </header>
      {showFilter && sections.length > 0 ? (
        <div className="flex flex-col gap-1">
          <label htmlFor={`${id}-section`} className="text-sm font-medium">
            {t('activities.attendanceStats.list.section')}
          </label>
          <select
            id={`${id}-section`}
            className="border-input bg-background min-h-11 rounded-md border px-3 text-base"
            value={sectionId}
            data-testid="attendance-groups-section"
            onChange={(event) => {
              setSectionId(event.target.value)
              setPage(1)
            }}
          >
            <option value="">{t('activities.attendanceStats.list.allSections')}</option>
            {sections.map((section) => (
              <option key={section.id} value={section.id}>
                {section.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      {body}
    </section>
  )
}

export function AttendanceGroupsPage() {
  return <ActivitiesClubFrame>{() => <AttendanceGroups />}</ActivitiesClubFrame>
}
