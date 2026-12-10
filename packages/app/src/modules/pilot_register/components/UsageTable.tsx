'use client'
// `/backend/operator/usage` (operator usage statistics spec *UI* → Usage; REQ-US03, REQ-US06, REQ-US12; #1400): the
// watched clubs (counted rows and staging pilots) with their group, last staff sign-in, accounts signed in during the
// last 7 days with the trend, and sessions held / with attendance recorded during the last 7 days; filter by group,
// search by club name or slug, sort by name, activity or trend; the "Not counted" view lists the unmarked rest. Phone
// first: the 7-day activity is the column next to the club and the group shows under the club name below `sm`; the
// platform table scrolls the other columns inside its card. States:
// loading, empty (when rows appear), load error with retry, no access and configuration missing (503).
import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { DataTable } from '@open-mercato/ui/backend/DataTable'
import { Button } from '@open-mercato/ui/primitives/button'
import type { FilterDef, FilterValues } from '@open-mercato/ui/backend/FilterOverlay'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { Notice, StatusTag, TableLoadError } from '@vereino/ui'
import { PILOT_STATUSES } from '../lib/status'
import { USAGE_SORTS } from '../lib/usage-list'
import { errorStatus, formatDay } from './pilot-client'
import {
  GROUP_TONES,
  readUsage,
  type UsageClubView,
  type UsageGroup,
  type UsageListParams,
  type UsageSort,
} from './usage-client'

const PAGE_SIZE = 50
const GROUPS: readonly UsageGroup[] = [...PILOT_STATUSES, 'staging_pilot']

type Translate = ReturnType<typeof useT>
type View = 'watched' | 'not_counted'

export function groupLabel(group: UsageGroup, t: Translate): string {
  return group === 'staging_pilot' ? t('pilot_register.stagingPilot.badge') : t(`pilot_register.status.${group}`)
}

/** The list query of the applied filters. */
export function usageParams(view: View, filters: FilterValues, search: string, page: number): UsageListParams {
  const group = typeof filters.group === 'string' && filters.group ? (filters.group as UsageGroup) : undefined
  const sort =
    typeof filters.sort === 'string' && (USAGE_SORTS as readonly string[]).includes(filters.sort)
      ? (filters.sort as UsageSort)
      : 'club'
  return {
    counted: view,
    ...(view === 'watched' && group ? { group } : {}),
    ...(search.trim() ? { q: search.trim() } : {}),
    sort,
    page,
    pageSize: PAGE_SIZE,
  }
}

function Trend({ row, t }: { row: UsageClubView; t: Translate }) {
  const trend = row.active7dTrend
  if (!trend) return null
  const arrow = trend.direction === 'up' ? '↑' : trend.direction === 'down' ? '↓' : '→'
  const label =
    trend.percent === null
      ? t(`pilot_register.usage.trend.${trend.direction}NoPercent`)
      : t(`pilot_register.usage.trend.${trend.direction}`, { percent: Math.abs(trend.percent) })
  return (
    <span className="text-muted-foreground ml-1 whitespace-nowrap" data-testid={`usage-trend-${trend.direction}`}>
      <span aria-hidden="true">
        {arrow}
        {trend.percent === null ? '' : ` ${String(Math.abs(trend.percent))} %`}
      </span>
      <span className="sr-only">{label}</span>
    </span>
  )
}

function columnsFor(t: Translate, locale: string) {
  const dash = <span className="text-muted-foreground">—</span>
  return [
    {
      accessorKey: 'clubName',
      header: t('pilot_register.columns.club'),
      enableSorting: false,
      meta: { priority: 1 },
      cell: ({ row }: { row: { original: UsageClubView } }) => (
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{row.original.clubName}</span>
          {row.original.clubSlug ? (
            <span className="text-muted-foreground text-xs">{row.original.clubSlug}</span>
          ) : null}
          {row.original.group ? (
            <span className="sm:hidden">
              <StatusTag status={GROUP_TONES[row.original.group]}>{groupLabel(row.original.group, t)}</StatusTag>
            </span>
          ) : null}
        </span>
      ),
    },
    {
      accessorKey: 'active7d',
      header: t('pilot_register.usage.columns.active7d'),
      enableSorting: false,
      meta: { priority: 1 },
      cell: ({ row }: { row: { original: UsageClubView } }) =>
        row.original.active7d === null ? (
          dash
        ) : (
          <span className="tabular-nums" data-testid="usage-active7d">
            {row.original.active7d}
            <Trend row={row.original} t={t} />
          </span>
        ),
    },
    {
      accessorKey: 'group',
      header: t('pilot_register.usage.columns.group'),
      enableSorting: false,
      meta: { priority: 1 },
      cell: ({ row }: { row: { original: UsageClubView } }) =>
        row.original.group ? (
          <StatusTag status={GROUP_TONES[row.original.group]} data-testid={`usage-group-${row.original.group}`}>
            {groupLabel(row.original.group, t)}
          </StatusTag>
        ) : (
          <StatusTag status="neutral" data-testid="usage-group-not-counted">
            {t('pilot_register.notCounted')}
          </StatusTag>
        ),
    },
    {
      accessorKey: 'lastStaffSignInDay',
      header: t('pilot_register.usage.columns.staffLast'),
      enableSorting: false,
      meta: { priority: 2 },
      cell: ({ row }: { row: { original: UsageClubView } }) =>
        row.original.lastStaffSignInDay ? (
          <span className="whitespace-nowrap">{formatDay(row.original.lastStaffSignInDay, locale)}</span>
        ) : (
          dash
        ),
    },
    {
      accessorKey: 'sessionsHeld7d',
      header: t('pilot_register.usage.columns.sessions7d'),
      enableSorting: false,
      meta: { priority: 2 },
      cell: ({ row }: { row: { original: UsageClubView } }) =>
        row.original.sessionsHeld7d === null ? (
          dash
        ) : (
          <span className="whitespace-nowrap tabular-nums" data-testid="usage-sessions7d">
            {t('pilot_register.usage.sessionsWithAttendance', {
              held: row.original.sessionsHeld7d,
              attendance: row.original.sessionsAttendance7d ?? 0,
            })}
          </span>
        ),
    },
  ]
}

export function UsageTable() {
  const t = useT()
  const locale = useLocale()
  const [view, setView] = React.useState<View>('watched')
  const [page, setPage] = React.useState(1)
  const [filters, setFilters] = React.useState<FilterValues>({})
  const [search, setSearch] = React.useState('')
  const params = usageParams(view, filters, search, page)
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['pilot_register-usage', params],
    queryFn: () => readUsage(params),
    retry: false,
  })
  const columns = React.useMemo(() => columnsFor(t, locale), [t, locale])
  const filterDefs = React.useMemo<FilterDef[]>(
    () => [
      ...(view === 'watched'
        ? [
            {
              id: 'group',
              label: t('pilot_register.usage.columns.group'),
              type: 'select' as const,
              options: GROUPS.map((group) => ({ value: group, label: groupLabel(group, t) })),
            },
          ]
        : []),
      {
        id: 'sort',
        label: t('pilot_register.usage.sort.label'),
        type: 'select' as const,
        options: USAGE_SORTS.map((sort) => ({ value: sort, label: t(`pilot_register.usage.sort.${sort}`) })),
      },
    ],
    [t, view],
  )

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
  const switchTo = (next: View) => {
    setView(next)
    setFilters({})
    setPage(1)
  }

  return (
    <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2">
      <DataTable<UsageClubView>
        title={t('pilot_register.usage.title')}
        titleHeadingLevel={1}
        actions={
          <div className="flex flex-wrap gap-2" role="group" aria-label={t('pilot_register.usage.view.label')}>
            {(['watched', 'not_counted'] as const).map((entry) => (
              <Button
                key={entry}
                type="button"
                variant={view === entry ? 'default' : 'outline'}
                aria-pressed={view === entry}
                data-testid={`usage-view-${entry}`}
                onClick={() => {
                  switchTo(entry)
                }}
              >
                {t(`pilot_register.usage.view.${entry}`)}
              </Button>
            ))}
          </div>
        }
        columns={columns}
        data={data?.items ?? []}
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
        emptyState={
          <p className="text-muted-foreground text-sm" data-testid="usage-empty">
            {t(view === 'watched' ? 'pilot_register.usage.empty' : 'pilot_register.usage.emptyNotCounted')}
          </p>
        }
        searchValue={search}
        onSearchChange={(value: string) => {
          setSearch(value)
          setPage(1)
        }}
        searchPlaceholder={t('pilot_register.search')}
        filters={filterDefs}
        filterValues={filters}
        onFiltersApply={(values: FilterValues) => {
          setFilters(values)
          setPage(1)
        }}
        onFiltersClear={() => {
          setFilters({})
          setPage(1)
        }}
        pagination={{
          page,
          pageSize: PAGE_SIZE,
          total: data?.total ?? 0,
          totalPages: data?.totalPages ?? 0,
          onPageChange: setPage,
        }}
      />
      {data?.dataUpTo ? (
        <p className="text-muted-foreground text-xs" data-testid="usage-data-up-to">
          {t('pilot_register.usage.dataUpTo', { day: formatDay(data.dataUpTo, locale) })}
        </p>
      ) : null}
    </div>
  )
}
