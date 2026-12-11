'use client'
// `/backend/operator/usage/[pilotId]` (operator usage statistics spec *UI* → Club usage; REQ-US05, REQ-US12, J-US01;
// #1397): the register summary (group, dates, tier, last staff sign-in, quiet flag, a link to the register row) and one
// chart per metric group — accounts signed in during 7 days by role, sessions, club events and messages, charges and
// payments, active players per month — per day, week or month over 30 days, 90 days or 12 months. Absent data is a gap,
// never 0: the usage charts are bar charts (a line hides a lone value between two gaps), the monthly active players a
// line. Each chart has a table of its values (charts are not the only carrier). Desktop first; at 375 px the charts
// stack full width. States: loading, not found, error with retry, no access, configuration missing, no data yet.
import * as React from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { BarChart, LineChart } from '@open-mercato/ui/backend/charts'
import { Button } from '@open-mercato/ui/primitives/button'
import { Spinner } from '@open-mercato/ui/primitives/spinner'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import type { UsageMetricKey } from '@vereino/core'
import { Notice, TableLoadError } from '@vereino/ui'
import { USAGE_GRANULARITIES } from '../lib/usage-detail'
import {
  PILOTS_HREF,
  USAGE_HREF,
  errorStatus,
  formatDay,
  formatMonth,
  readUsageDetail,
  type UsageDetail,
  type UsageGranularity,
} from './pilot-client'
import { GroupTag, QuietTag } from './UsageTable'

type Translate = ReturnType<typeof useT>

const RANGES = [30, 90, 365] as const
type RangeDays = (typeof RANGES)[number]

/** The range ending yesterday in Warsaw (the clubs' calendar), as `from`/`to`. */
function rangeOf(days: RangeDays): { from: string; to: string } {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw' }).format(new Date())
  const shift = (date: string, by: number) => {
    const value = new Date(`${date}T00:00:00Z`)
    value.setUTCDate(value.getUTCDate() + by)
    return value.toISOString().slice(0, 10)
  }
  const to = shift(today, -1)
  return { from: shift(to, -(days - 1)), to }
}

type ChartSpec = { id: string; kind: 'line' | 'bar'; metrics: readonly UsageMetricKey[] }

const CHARTS: readonly ChartSpec[] = [
  {
    id: 'signins',
    kind: 'bar',
    metrics: [
      'signins_7d.club_admin',
      'signins_7d.coach',
      'signins_7d.guardian',
      'signins_7d.participant',
      'signins_7d.any',
    ],
  },
  { id: 'sessions', kind: 'bar', metrics: ['sessions.held', 'sessions.attendance_recorded', 'sessions.cancelled'] },
  {
    id: 'activity',
    kind: 'bar',
    metrics: ['club_events.created', 'messages.staff', 'messages.family', 'attendance.family_declarations'],
  },
  { id: 'money', kind: 'bar', metrics: ['charges.issued', 'payments.recorded'] },
]

function periodLabel(period: string, granularity: UsageGranularity, locale: string): string {
  return granularity === 'month' ? formatMonth(period, locale) : formatDay(period, locale)
}

/** A chart's rows: one per period, keyed by the metric's label (the legend shows the keys). */
function chartRows(
  detail: UsageDetail,
  metrics: readonly UsageMetricKey[],
  labels: readonly string[],
  locale: string,
): Array<Record<string, string | number | null>> {
  return detail.periods.map((period, index) => {
    const row: Record<string, string | number | null> = {
      period: periodLabel(period, detail.granularity, locale),
    }
    metrics.forEach((metric, metricIndex) => {
      row[labels[metricIndex]] = detail.series[metric][index]?.value ?? null
    })
    return row
  })
}

function ValuesTable({
  caption,
  rows,
  columns,
  testId,
}: {
  caption: string
  rows: Array<Record<string, string | number | null>>
  columns: readonly string[]
  testId: string
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm" data-testid={testId}>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-border border-b text-left">
            {columns.map((column) => (
              <th key={column} scope="col" className="px-2 py-1 font-medium whitespace-nowrap">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index} className="border-border border-b last:border-b-0">
              {columns.map((column, columnIndex) =>
                columnIndex === 0 ? (
                  <th key={column} scope="row" className="px-2 py-1 text-left font-normal whitespace-nowrap">
                    {row[column]}
                  </th>
                ) : (
                  <td key={column} className="px-2 py-1 tabular-nums">
                    {row[column] ?? '—'}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function ChartSection({
  title,
  kind,
  rows,
  categories,
  t,
  testId,
}: {
  title: string
  kind: 'line' | 'bar'
  rows: Array<Record<string, string | number | null>>
  categories: string[]
  t: Translate
  testId: string
}) {
  const [showTable, setShowTable] = React.useState(false)
  const headingId = `${testId}-title`
  const hasData = rows.some((row) => categories.some((category) => row[category] !== null))
  const shared = {
    data: rows,
    index: 'period',
    categories,
    bare: true,
    animate: false,
    heightClassName: 'h-56',
    valueFormatter: (value: number) => String(value),
    emptyMessage: t('pilot_register.usage.detail.noData'),
  }
  return (
    <section className="bg-card min-w-0 rounded-lg border p-4" aria-labelledby={headingId} data-testid={testId}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id={headingId} className="text-base font-medium">
          {title}
        </h2>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-expanded={showTable}
          data-testid={`${testId}-table-toggle`}
          onClick={() => {
            setShowTable(!showTable)
          }}
        >
          {t(showTable ? 'pilot_register.usage.detail.hideTable' : 'pilot_register.usage.detail.showTable')}
        </Button>
      </div>
      {hasData ? (
        kind === 'line' ? (
          <LineChart {...shared} connectNulls />
        ) : (
          <BarChart {...shared} />
        )
      ) : (
        <p className="text-muted-foreground text-sm" data-testid={`${testId}-empty`}>
          {t('pilot_register.usage.detail.noData')}
        </p>
      )}
      {showTable ? (
        <div className="mt-3">
          <ValuesTable
            caption={title}
            rows={rows}
            columns={[t('pilot_register.usage.detail.period'), ...categories]}
            testId={`${testId}-table`}
          />
        </div>
      ) : null}
    </section>
  )
}

function Fact({ label, value, testId }: { label: string; value: React.ReactNode; testId: string }) {
  return (
    <div className="grid gap-0.5">
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="text-sm" data-testid={testId}>
        {value}
      </dd>
    </div>
  )
}

function ToggleGroup<T extends string | number>({
  label,
  values,
  value,
  onChange,
  text,
  testId,
}: {
  label: string
  values: readonly T[]
  value: T
  onChange: (next: T) => void
  text: (entry: T) => string
  testId: string
}) {
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label={label}>
      {values.map((entry) => (
        <Button
          key={String(entry)}
          type="button"
          size="sm"
          variant={entry === value ? 'default' : 'outline'}
          aria-pressed={entry === value}
          data-testid={`${testId}-${String(entry)}`}
          onClick={() => {
            onChange(entry)
          }}
        >
          {text(entry)}
        </Button>
      ))}
    </div>
  )
}

export function UsageDetailView({ pilotId }: { pilotId: string }) {
  const t = useT()
  const locale = useLocale()
  const [granularity, setGranularity] = React.useState<UsageGranularity>('day')
  const [days, setDays] = React.useState<RangeDays>(90)
  const params = { ...rangeOf(days), granularity }
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['pilot_register-usage-detail', pilotId, params],
    queryFn: () => readUsageDetail(pilotId, params),
    retry: false,
  })

  if (data === null) {
    return (
      <Notice data-testid="pilots-no-access">
        <p>{t('pilot_register.noAccess')}</p>
      </Notice>
    )
  }
  const status = errorStatus(error)
  if (status === 503) {
    return (
      <Notice data-testid="pilots-configuration-missing">
        <p>{t('pilot_register.errors.configuration_missing')}</p>
      </Notice>
    )
  }
  if (status === 404) {
    return (
      <Notice data-testid="usage-detail-not-found">
        <p>{t('pilot_register.errors.pilot_not_found')}</p>
        <Link className="underline underline-offset-4" href={USAGE_HREF}>
          {t('pilot_register.usage.backToList')}
        </Link>
      </Notice>
    )
  }
  if (error) {
    return (
      <TableLoadError
        message={t('pilot_register.errors.load')}
        retryLabel={t('pilot_register.common.retry')}
        onRetry={() => void refetch()}
      />
    )
  }
  if (isLoading || !data) {
    return (
      <div className="flex h-48 items-center justify-center" data-testid="usage-detail-loading">
        <Spinner className="text-muted-foreground h-6 w-6" />
      </div>
    )
  }

  const { pilot } = data
  const metricLabel = (metric: UsageMetricKey) => t(`pilot_register.usage.metrics.${metric}`)
  const playersLabel = t('pilot_register.usage.detail.activePlayers')
  const playersRows = data.activePlayers.map((entry) => ({
    period: formatMonth(entry.month, locale),
    [playersLabel]: entry.value,
  }))

  return (
    <div className="grid min-w-0 gap-6" data-testid="usage-detail">
      <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div className="grid min-w-0 gap-1">
          <Link className="text-muted-foreground text-sm underline-offset-4 hover:underline" href={USAGE_HREF}>
            {t('pilot_register.usage.backToList')}
          </Link>
          <h1 className="text-xl font-semibold break-words">
            {pilot.clubName}
            {pilot.clubSlug ? (
              <span className="text-muted-foreground ml-2 text-base font-normal">({pilot.clubSlug})</span>
            ) : null}
          </h1>
          <div className="flex flex-wrap items-center gap-2">
            <GroupTag group={pilot.group} t={t} />
            {pilot.quietSince ? <QuietTag since={pilot.quietSince} t={t} locale={locale} /> : null}
            {pilot.clubDeleted ? (
              <span className="text-muted-foreground text-sm">{t('pilot_register.usage.detail.clubDeleted')}</span>
            ) : null}
          </div>
        </div>
        <Button asChild variant="outline">
          <Link href={`${PILOTS_HREF}/${pilot.id}`} data-testid="usage-detail-register-link">
            {t('pilot_register.usage.detail.registerRow')}
          </Link>
        </Button>
      </div>
      <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Fact
          label={t('pilot_register.fields.startDate')}
          value={formatDay(pilot.counted ? pilot.startDate : pilot.stagingPilotSince, locale)}
          testId="usage-detail-start"
        />
        <Fact
          label={t('pilot_register.fields.endDate')}
          value={formatDay(pilot.endDate, locale)}
          testId="usage-detail-end"
        />
        <Fact
          label={t('pilot_register.usage.columns.staffLast')}
          value={
            data.lastStaffSignInDay
              ? formatDay(data.lastStaffSignInDay, locale)
              : data.latestDay
                ? t('pilot_register.usage.never')
                : '—'
          }
          testId="usage-detail-staff-last"
        />
        <Fact
          label={t('pilot_register.usage.detail.dataUpTo')}
          value={formatDay(data.latestDay, locale)}
          testId="usage-detail-latest"
        />
      </dl>
      <div className="flex flex-wrap items-center gap-4">
        <ToggleGroup
          label={t('pilot_register.usage.detail.granularity')}
          values={USAGE_GRANULARITIES}
          value={granularity}
          onChange={setGranularity}
          text={(entry) => t(`pilot_register.usage.detail.granularities.${entry}`)}
          testId="usage-granularity"
        />
        <ToggleGroup
          label={t('pilot_register.usage.detail.range')}
          values={RANGES}
          value={days}
          onChange={setDays}
          text={(entry) => t(`pilot_register.usage.detail.ranges.${String(entry)}`)}
          testId="usage-range"
        />
      </div>
      {data.latestDay === null ? (
        <Notice data-testid="usage-detail-empty">
          <p>{t('pilot_register.usage.detail.empty')}</p>
        </Notice>
      ) : null}
      <div className="grid min-w-0 gap-4 xl:grid-cols-2">
        {CHARTS.map((chart) => {
          const labels = chart.metrics.map(metricLabel)
          return (
            <ChartSection
              key={chart.id}
              title={t(`pilot_register.usage.detail.charts.${chart.id}`)}
              kind={chart.kind}
              rows={chartRows(data, chart.metrics, labels, locale)}
              categories={labels}
              t={t}
              testId={`usage-chart-${chart.id}`}
            />
          )
        })}
        <ChartSection
          title={t('pilot_register.usage.detail.charts.players')}
          kind="line"
          rows={playersRows}
          categories={[playersLabel]}
          t={t}
          testId="usage-chart-players"
        />
      </div>
    </div>
  )
}
