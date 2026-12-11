'use client'
// `/backend/operator/usage/summary` (operator usage statistics spec *UI* → comparison; REQ-US04, DD-US08, J-US03;
// #1397): one row per group (register status and "Staging pilot") with the number of watched clubs and the medians of
// the headline values over the last 7 or 30 club days or a calendar month. Clubs are grouped by their status today (the
// page says so). States: loading, error with retry, no access, configuration missing; a group without clubs shows "—".
import * as React from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { DataTable } from '@open-mercato/ui/backend/DataTable'
import { Button } from '@open-mercato/ui/primitives/button'
import { Input } from '@open-mercato/ui/primitives/input'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { Notice, TableLoadError } from '@vereino/ui'
import { SUMMARY_PERIODS, type SummaryGroup } from '../lib/usage-summary'
import { USAGE_HREF, errorStatus, formatDay, readUsageSummary, type SummaryPeriodKind } from './pilot-client'
import { GroupTag } from './UsageTable'

type Translate = ReturnType<typeof useT>

/** The current month as `YYYY-MM` in Warsaw (the clubs' calendar). */
function currentMonth(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw' }).format(new Date()).slice(0, 7)
}

function formatValue(value: number | null, locale: string, suffix = ''): React.ReactNode {
  if (value === null) return <span className="text-muted-foreground">—</span>
  return `${value.toLocaleString(locale, { maximumFractionDigits: 1 })}${suffix}`
}

function columnsFor(t: Translate, locale: string) {
  const value = (key: keyof SummaryGroup, suffix = '') => ({
    accessorKey: key,
    header: t(`pilot_register.usage.summary.columns.${key}`),
    enableSorting: false,
    meta: { priority: key === 'active7d' ? 1 : 2 },
    cell: ({ row }: { row: { original: SummaryGroup } }) => (
      <span className="tabular-nums" data-testid={`summary-${key}`}>
        {formatValue(row.original[key] as number | null, locale, suffix)}
      </span>
    ),
  })
  return [
    {
      accessorKey: 'group',
      header: t('pilot_register.usage.columns.group'),
      enableSorting: false,
      meta: { priority: 1 },
      cell: ({ row }: { row: { original: SummaryGroup } }) => <GroupTag group={row.original.group} t={t} />,
    },
    {
      accessorKey: 'clubs',
      header: t('pilot_register.usage.summary.columns.clubs'),
      enableSorting: false,
      meta: { priority: 1 },
      cell: ({ row }: { row: { original: SummaryGroup } }) => (
        <span className="tabular-nums" data-testid="summary-clubs">
          {row.original.clubs}
        </span>
      ),
    },
    value('active7d'),
    value('sessionsPerWeek'),
    value('attendanceShare', ' %'),
    value('paymentsPerWeek'),
    value('messagesPerWeek'),
  ]
}

export function UsageSummaryView() {
  const t = useT()
  const locale = useLocale()
  const [period, setPeriod] = React.useState<SummaryPeriodKind>('7d')
  const [month, setMonth] = React.useState(currentMonth)
  const params = period === 'month' ? { period, month } : { period }
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['pilot_register-usage-summary', params],
    queryFn: () => readUsageSummary(params),
    retry: false,
  })
  const columns = React.useMemo(() => columnsFor(t, locale), [t, locale])

  if (data === null) {
    return (
      <Notice data-testid="pilots-no-access">
        <p>{t('pilot_register.noAccess')}</p>
      </Notice>
    )
  }
  if (errorStatus(error) === 503) {
    return (
      <Notice data-testid="pilots-configuration-missing">
        <p>{t('pilot_register.errors.configuration_missing')}</p>
      </Notice>
    )
  }

  return (
    <div className="min-w-0 space-y-3" data-testid="usage-summary">
      <Link className="text-muted-foreground text-sm underline-offset-4 hover:underline" href={USAGE_HREF}>
        {t('pilot_register.usage.backToList')}
      </Link>
      <DataTable<SummaryGroup>
        title={t('pilot_register.usage.summary.title')}
        titleHeadingLevel={1}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap gap-2" role="group" aria-label={t('pilot_register.usage.summary.period')}>
              {SUMMARY_PERIODS.map((kind) => (
                <Button
                  key={kind}
                  type="button"
                  variant={period === kind ? 'default' : 'outline'}
                  aria-pressed={period === kind}
                  data-testid={`summary-period-${kind}`}
                  onClick={() => {
                    setPeriod(kind)
                  }}
                >
                  {t(`pilot_register.usage.summary.periods.${kind}`)}
                </Button>
              ))}
            </div>
            {period === 'month' ? (
              <Input
                type="month"
                className="w-40"
                value={month}
                max={currentMonth()}
                aria-label={t('pilot_register.usage.summary.month')}
                data-testid="summary-month"
                onChange={(event: React.ChangeEvent<HTMLInputElement>) => {
                  if (/^\d{4}-\d{2}$/.test(event.target.value)) setMonth(event.target.value)
                }}
              />
            ) : null}
          </div>
        }
        columns={columns}
        data={data?.groups ?? []}
        isLoading={isLoading}
        error={
          error ? (
            <TableLoadError
              message={t('pilot_register.errors.load')}
              retryLabel={t('pilot_register.common.retry')}
              onRetry={() => void refetch()}
            />
          ) : null
        }
        emptyState={<p className="text-muted-foreground text-sm">{t('pilot_register.usage.noDataYet')}</p>}
      />
      <p className="text-muted-foreground text-xs" data-testid="summary-note">
        {data
          ? t('pilot_register.usage.summary.note', {
              from: formatDay(data.period.from, locale),
              to: formatDay(data.period.to, locale),
            })
          : null}
      </p>
    </div>
  )
}
