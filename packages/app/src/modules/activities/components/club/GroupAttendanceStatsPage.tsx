'use client'
// `/club/attendance/groups/[groupId]` — a group's attendance statistics on the phone (E51, D-068; spec J-ST01,
// REQ-ST01–ST03, REQ-ST05; phase 1, #1687): this month, last month and the season with the excused share, the
// trainings still waiting for their attendance list, and the group's children sorted from the lowest rate of the
// chosen period, a child with the fading flag marked. A child row expands to their three periods and the sessions they
// missed this month. The read is `GET /api/activities/attendance-stats/groups/{groupId}`; its 403 (no report feature)
// and 404 (a group outside the caller's reach) become the page's own states and never reach react-query as errors
// (lesson `query-error-with-403-status-raises-platform-toast`). The group page links here (`club-group-attendance`).
import * as React from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { Button } from '@open-mercato/ui/primitives/button'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { MemberSkeleton, SectionVocabularyScope, StatusTag, useClubTimeZone, useVocabularyT } from '@vereino/ui'
import { sortChildren, type StatsPeriodKey } from '../../lib/attendance-stats'
import type { ChildAttendance, GroupAttendanceView } from '../../services/attendance-stats'
import { OWN_FORBIDDEN_STATE } from '../client-helpers'
import { ActivitiesClubFrame } from './ActivitiesClubFrame'

export type Translate = (key: string, params?: Record<string, string | number>) => string

type Block = GroupAttendanceView['thisMonth']

type Answer = { status: 'ok'; view: GroupAttendanceView } | { status: 'forbidden' } | { status: 'not_found' }

function useGroupAttendanceStats(groupId: string) {
  return useQuery({
    queryKey: ['activities-attendance-stats-group', groupId],
    queryFn: async (): Promise<Answer> => {
      const call = await apiCall<GroupAttendanceView>(
        `/api/activities/attendance-stats/groups/${encodeURIComponent(groupId)}`,
        OWN_FORBIDDEN_STATE,
      )
      if (call.status === 403) return { status: 'forbidden' }
      if (call.status === 404 || call.status === 400) return { status: 'not_found' }
      if (!call.ok || !call.result) throw new Error(String(call.status))
      return { status: 'ok', view: call.result }
    },
  })
}

export function usePercent(): (value: number) => string {
  const locale = useLocale()
  return React.useMemo(() => {
    const format = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 })
    return (value: number) => format.format(value / 100)
  }, [locale])
}

export function useSessionTime(): (iso: string) => string {
  const locale = useLocale()
  const timeZone = useClubTimeZone() ?? undefined
  return React.useMemo(() => {
    const format = new Intl.DateTimeFormat(locale, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      timeZone,
    })
    return (iso: string) => format.format(new Date(iso))
  }, [locale, timeZone])
}

const PERIOD_LABEL: Record<StatsPeriodKey, string> = {
  thisMonth: 'activities.attendanceStats.periods.thisMonth',
  lastMonth: 'activities.attendanceStats.periods.lastMonth',
  season: 'activities.attendanceStats.periods.season',
}

const PERIODS: readonly StatsPeriodKey[] = ['thisMonth', 'lastMonth', 'season']

/** "82 %" with "10 % excused" (hidden when no excused absence), or "—" without a counted session. */
export function Rate({ block, t, testId }: { block: Block; t: Translate; testId: string }) {
  const percent = usePercent()
  if (block.ratePct === null) {
    return (
      <span className="text-muted-foreground" data-testid={testId}>
        —
      </span>
    )
  }
  return (
    <span className="flex flex-wrap items-baseline gap-x-2" data-testid={testId}>
      <span className="font-semibold tabular-nums">{percent(block.ratePct)}</span>
      {block.excused > 0 && block.excusedPct !== null ? (
        <span className="text-muted-foreground text-sm tabular-nums">
          {t('activities.attendanceStats.excusedShare', { value: percent(block.excusedPct) })}
        </span>
      ) : null}
    </span>
  )
}

function Tiles({ view, t }: { view: GroupAttendanceView; t: Translate }) {
  return (
    <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3" data-testid="attendance-stats-tiles">
      {PERIODS.map((period) => (
        <div key={period} className="bg-muted/40 flex flex-col gap-1 rounded-md p-3">
          <dt className="text-muted-foreground text-xs">{t(PERIOD_LABEL[period])}</dt>
          <dd className="text-xl">
            <Rate block={view[period]} t={t} testId={`attendance-stats-${period}`} />
          </dd>
        </div>
      ))}
    </dl>
  )
}

function Unsettled({ view, t }: { view: GroupAttendanceView; t: Translate }) {
  const time = useSessionTime()
  const [open, setOpen] = React.useState(false)
  if (view.unsettled.total === 0) return null
  return (
    <div className="border-status-warning-border bg-status-warning-bg flex flex-col gap-2 rounded-md border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-status-warning-text text-sm font-medium" data-testid="attendance-stats-unsettled">
          {t('activities.attendanceStats.unsettled', { count: view.unsettled.total })}
        </p>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          aria-expanded={open}
          aria-controls="attendance-stats-unsettled-list"
          onClick={() => {
            setOpen((value) => !value)
          }}
        >
          {t('activities.attendanceStats.settle')}
        </Button>
      </div>
      {open ? (
        <ul
          id="attendance-stats-unsettled-list"
          className="flex flex-col"
          data-testid="attendance-stats-unsettled-list"
        >
          {view.unsettled.items.map((item) => (
            <li key={item.occurrenceId} className="border-t first:border-t-0">
              <Link
                href={`/club/occurrences/${encodeURIComponent(item.occurrenceId)}/attendance`}
                className="text-primary inline-flex min-h-11 items-center text-sm underline"
              >
                {time(item.startAt)}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

function PeriodSwitch({
  value,
  onChange,
  t,
}: {
  value: StatsPeriodKey
  onChange: (period: StatsPeriodKey) => void
  t: Translate
}) {
  const refs = React.useRef<Array<HTMLButtonElement | null>>([])
  const move = (index: number) => {
    const next = (index + PERIODS.length) % PERIODS.length
    onChange(PERIODS[next])
    refs.current[next]?.focus()
  }
  return (
    <div
      role="radiogroup"
      aria-label={t('activities.attendanceStats.periodSwitch')}
      className="bg-muted inline-flex self-start rounded-md p-1"
      data-testid="attendance-stats-period"
    >
      {PERIODS.map((period, index) => {
        const checked = period === value
        return (
          <button
            key={period}
            ref={(element) => {
              refs.current[index] = element
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={checked ? 0 : -1}
            data-period={period}
            className={`min-h-11 rounded px-3 text-sm ${checked ? 'bg-background font-medium shadow-sm' : 'text-muted-foreground'}`}
            onClick={() => {
              onChange(period)
            }}
            onKeyDown={(event) => {
              if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
                event.preventDefault()
                move(index + 1)
              } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
                event.preventDefault()
                move(index - 1)
              }
            }}
          >
            {t(PERIOD_LABEL[period])}
          </button>
        )
      })}
    </div>
  )
}

function ChildRow({ child, period, t }: { child: ChildAttendance; period: StatsPeriodKey; t: Translate }) {
  const [open, setOpen] = React.useState(false)
  const time = useSessionTime()
  const detailsId = `attendance-child-${child.personId}`
  return (
    <li className="border-t first:border-t-0" data-testid="attendance-stats-child" data-person-id={child.personId}>
      <button
        type="button"
        className="hover:bg-muted/50 flex min-h-11 w-full flex-wrap items-center justify-between gap-2 py-3 text-left focus-visible:outline-2"
        aria-expanded={open}
        aria-controls={detailsId}
        onClick={() => {
          setOpen((value) => !value)
        }}
      >
        <span className="font-medium" data-testid="attendance-stats-child-name">
          {child.displayName}
        </span>
        <span className="flex flex-wrap items-center gap-2">
          <Rate block={child[period]} t={t} testId="attendance-stats-child-rate" />
          {child.fading ? (
            <StatusTag status="warning" data-testid="attendance-stats-fading">
              {t('activities.attendanceStats.fading', {
                attended: child.last4Weeks.attended,
                counted: child.last4Weeks.counted,
              })}
            </StatusTag>
          ) : null}
        </span>
      </button>
      {open ? (
        <div id={detailsId} className="flex flex-col gap-2 pb-3" data-testid="attendance-stats-child-details">
          <dl className="grid grid-cols-1 gap-1 text-sm sm:grid-cols-3">
            {PERIODS.map((key) => (
              <div key={key} className="flex flex-col">
                <dt className="text-muted-foreground text-xs">{t(PERIOD_LABEL[key])}</dt>
                <dd>
                  <Rate block={child[key]} t={t} testId={`attendance-stats-child-${key}`} />
                </dd>
              </div>
            ))}
          </dl>
          <p className="text-sm font-medium">
            {t('activities.attendanceStats.missedThisMonth', { count: child.missedThisMonth.length })}
          </p>
          {child.missedThisMonth.length > 0 ? (
            <ul className="text-muted-foreground flex flex-col gap-1 text-sm" data-testid="attendance-stats-missed">
              {child.missedThisMonth.map((missed) => (
                <li key={missed.occurrenceId}>
                  {time(missed.startAt)}
                  {missed.excused ? ` · ${t('activities.attendanceStats.excused')}` : ''}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </li>
  )
}

function Children({ view, t }: { view: GroupAttendanceView; t: Translate }) {
  const [period, setPeriod] = React.useState<StatsPeriodKey>('season')
  const children = React.useMemo(() => sortChildren(view.children, period), [view.children, period])
  return (
    <section className="flex flex-col gap-3" aria-labelledby="attendance-stats-children-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="attendance-stats-children-title" className="text-lg font-semibold">
          {t('activities.attendanceStats.children.title')}
        </h2>
        <PeriodSwitch value={period} onChange={setPeriod} t={t} />
      </div>
      <p className="sr-only" aria-live="polite">
        {t('activities.attendanceStats.children.count', { count: children.length })}
      </p>
      {children.length === 0 ? (
        <p className="text-muted-foreground text-sm" data-testid="attendance-stats-children-empty">
          {t('activities.attendanceStats.children.empty')}
        </p>
      ) : (
        <ul className="bg-card flex flex-col rounded-lg border px-4" data-testid="attendance-stats-children">
          {children.map((child) => (
            <ChildRow key={child.personId} child={child} period={period} t={t} />
          ))}
        </ul>
      )}
    </section>
  )
}

function GroupStats({ view }: { view: GroupAttendanceView }) {
  const t = useVocabularyT(useT()) as Translate
  return (
    <div className="flex flex-col gap-4">
      <Tiles view={view} t={t} />
      {view.season.counted === 0 ? (
        <p className="text-muted-foreground text-sm" data-testid="attendance-stats-empty">
          {t('activities.attendanceStats.empty')}
        </p>
      ) : null}
      <Unsettled view={view} t={t} />
      <Children view={view} t={t} />
    </div>
  )
}

function GroupAttendance({ groupId }: { groupId: string }) {
  const t = useT()
  const query = useGroupAttendanceStats(groupId)
  const view = query.data?.status === 'ok' ? query.data.view : null

  let body: React.ReactNode
  if (query.data === undefined && query.isFetching) {
    body = <MemberSkeleton shape="rows" count={4} label={t('activities.attendanceStats.loading')} />
  } else if (query.data === undefined) {
    body = (
      <div role="alert" className="flex flex-col items-start gap-2">
        <p className="text-destructive text-sm">{t('activities.attendanceStats.errors.load')}</p>
        <Button type="button" variant="outline" className="min-h-11" onClick={() => void query.refetch()}>
          {t('activities.club.actions.retry')}
        </Button>
      </div>
    )
  } else if (query.data.status === 'forbidden') {
    body = (
      <p className="text-muted-foreground text-sm" data-testid="attendance-stats-no-access">
        {t('activities.attendanceStats.noAccess')}
      </p>
    )
  } else if (query.data.status === 'not_found') {
    body = (
      <div className="flex flex-col items-start gap-2" data-testid="attendance-stats-not-found">
        <p className="text-muted-foreground text-sm">{t('activities.attendanceStats.notFound')}</p>
        <Link href="/club/groups" className="text-primary inline-flex min-h-11 items-center text-sm underline">
          {t('activities.attendanceStats.backToGroups')}
        </Link>
      </div>
    )
  } else {
    body = (
      <SectionVocabularyScope call={apiCall} sectionId={query.data.view.group.sectionId}>
        <GroupStats view={query.data.view} />
      </SectionVocabularyScope>
    )
  }

  return (
    <section className="flex flex-col gap-4" data-testid="attendance-stats-group">
      <header className="flex flex-col gap-1">
        <Link
          href={`/club/groups/${encodeURIComponent(groupId)}`}
          className="text-primary inline-flex min-h-11 items-center self-start text-sm underline"
        >
          {t('activities.attendanceStats.back')}
        </Link>
        <h1 className="text-2xl font-semibold" data-testid="attendance-stats-title">
          {view
            ? t('activities.attendanceStats.titleWithGroup', { group: view.group.name })
            : t('activities.attendanceStats.title')}
        </h1>
      </header>
      {body}
    </section>
  )
}

export function GroupAttendanceStatsPage({ groupId }: { groupId: string }) {
  return <ActivitiesClubFrame>{() => <GroupAttendance groupId={groupId} />}</ActivitiesClubFrame>
}
