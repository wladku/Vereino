'use client'
// `/backend/operator/usage` (operator usage statistics spec *UI* → Usage; REQ-US03, REQ-US06, REQ-US12; #1396): every
// watched club (counted rows and staging pilots) with its group, the last staff sign-in, the accounts signed in during
// the last 7 days with the trend, and the sessions held and with attendance recorded over the last 7 club days; the
// "Not counted" view lists the other rows. Filter by group, search by club name or slug, sort by a column. A row opens
// the club's usage page (phase 2, #1397; it links to the register row). Phone first: at 375 px the club, group, quiet
// flag and 7-day active accounts stay; the trend has a text alternative. Phase 2 adds the "gone quiet" flag with its
// filter (quiet clubs first by default) and the link to the comparison by group. States: loading, empty (when rows
// appear), load error with retry, no access and configuration missing.
import * as React from 'react'
import { useRouter } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { DataTable } from '@open-mercato/ui/backend/DataTable'
import { Button } from '@open-mercato/ui/primitives/button'
import type { FilterDef, FilterValues } from '@open-mercato/ui/backend/FilterOverlay'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { Notice, StatusTag, TableLoadError } from '@vereino/ui'
import { STAGING_PILOT_GROUP } from '../lib/staging-pilot'
import { PILOT_STATUSES } from '../lib/status'
import Link from 'next/link'
import {
  STATUS_TONES,
  USAGE_SUMMARY_HREF,
  errorStatus,
  formatDay,
  readUsage,
  type UsageGroup,
  type UsageListItem,
  type UsageListParams,
  type UsageListSet,
  type UsageListSort,
  usageDetailHref,
} from './pilot-client'

const PAGE_SIZE = 50

type Translate = ReturnType<typeof useT>

const GROUPS: readonly UsageGroup[] = [...PILOT_STATUSES, STAGING_PILOT_GROUP]

const SORT_COLUMNS: Record<string, UsageListSort> = {
  clubName: 'club',
  active7d: 'active7d',
  lastStaffSignInDay: 'lastStaffSignIn',
}

/** The list query of the applied view, filters, search and sort. */
export function usageParams(
  set: UsageListSet,
  filters: FilterValues,
  search: string,
  sorting: { id: string; desc: boolean } | null,
  page: number,
  quietOnly = false,
): UsageListParams {
  const group = typeof filters.group === 'string' && filters.group ? (filters.group as UsageGroup) : undefined
  return {
    counted: set,
    ...(set === 'watched' && group ? { group } : {}),
    ...(set === 'watched' && quietOnly ? { quiet: 'true' as const } : {}),
    ...(search.trim() ? { q: search.trim() } : {}),
    sort: (sorting && SORT_COLUMNS[sorting.id]) ?? 'quiet',
    dir: sorting?.desc ? 'desc' : 'asc',
    page,
    pageSize: PAGE_SIZE,
  }
}

export function GroupTag({ group, t }: { group: UsageGroup; t: Translate }) {
  if (group === STAGING_PILOT_GROUP) {
    return (
      <StatusTag status="info" data-testid="usage-group-staging_pilot">
        {t('pilot_register.stagingPilot.tag')}
      </StatusTag>
    )
  }
  if (group === 'not_counted') {
    return (
      <StatusTag status="neutral" data-testid="usage-group-not_counted">
        {t('pilot_register.notCounted')}
      </StatusTag>
    )
  }
  return (
    <StatusTag status={STATUS_TONES[group]} data-testid={`usage-group-${group}`}>
      {t(`pilot_register.status.${group}`)}
    </StatusTag>
  )
}

const ARROWS = { up: '↑', down: '↓', flat: '→' } as const

function Active7d({ item, t }: { item: UsageListItem; t: Translate }) {
  if (item.active7d === null) return <span className="text-muted-foreground">—</span>
  const trend = item.active7dTrend
  const percent = Math.abs(item.active7dTrendPercent ?? 0)
  return (
    <span className="inline-flex items-baseline gap-1.5 whitespace-nowrap tabular-nums" data-testid="usage-active7d">
      <span>{item.active7d}</span>
      {trend ? (
        <span className="text-muted-foreground relative text-xs" data-testid={`usage-trend-${trend}`}>
          <span aria-hidden="true">
            {ARROWS[trend]} {percent} %
          </span>
          <span className="sr-only">{t(`pilot_register.usage.trend.${trend}`, { percent })}</span>
        </span>
      ) : null}
    </span>
  )
}

/** The "gone quiet" flag (#1397): a warning tag with the spell's first day. */
export function QuietTag({ since, t, locale }: { since: string; t: Translate; locale: string }) {
  return (
    <StatusTag status="warning" data-testid="usage-quiet">
      {t('pilot_register.usage.quietSince', { day: formatDay(since, locale) })}
    </StatusTag>
  )
}

function columnsFor(t: Translate, locale: string) {
  const dash = <span className="text-muted-foreground">—</span>
  return [
    {
      accessorKey: 'clubName',
      header: t('pilot_register.columns.club'),
      enableSorting: true,
      meta: { priority: 1 },
      cell: ({ row }: { row: { original: UsageListItem } }) => (
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{row.original.clubName}</span>
          {row.original.clubSlug ? (
            <span className="text-muted-foreground text-xs">{row.original.clubSlug}</span>
          ) : null}
        </span>
      ),
    },
    {
      accessorKey: 'group',
      header: t('pilot_register.usage.columns.group'),
      enableSorting: false,
      meta: { priority: 1 },
      // The quiet flag rides in the group cell, so it stays visible on a phone, where only two columns fit (#1397).
      cell: ({ row }: { row: { original: UsageListItem } }) => (
        <span className="flex flex-wrap items-center gap-1.5">
          <GroupTag group={row.original.group} t={t} />
          {row.original.quietSince ? <QuietTag since={row.original.quietSince} t={t} locale={locale} /> : null}
        </span>
      ),
    },
    {
      accessorKey: 'lastStaffSignInDay',
      header: t('pilot_register.usage.columns.staffLast'),
      enableSorting: true,
      meta: { priority: 2 },
      cell: ({ row }: { row: { original: UsageListItem } }) =>
        row.original.lastStaffSignInDay ? (
          <span className="whitespace-nowrap" data-testid="usage-staff-last">
            {formatDay(row.original.lastStaffSignInDay, locale)}
          </span>
        ) : row.original.latestDay ? (
          <span className="text-muted-foreground">{t('pilot_register.usage.never')}</span>
        ) : (
          dash
        ),
    },
    {
      accessorKey: 'active7d',
      header: t('pilot_register.usage.columns.active7d'),
      enableSorting: true,
      meta: { priority: 1 },
      cell: ({ row }: { row: { original: UsageListItem } }) => <Active7d item={row.original} t={t} />,
    },
    {
      accessorKey: 'sessionsHeld7d',
      header: t('pilot_register.usage.columns.sessions7d'),
      enableSorting: false,
      meta: { priority: 2 },
      cell: ({ row }: { row: { original: UsageListItem } }) =>
        row.original.sessionsHeld7d === null ? (
          dash
        ) : (
          <span className="whitespace-nowrap tabular-nums" data-testid="usage-sessions7d">
            {t('pilot_register.usage.sessions', {
              held: row.original.sessionsHeld7d,
              recorded: row.original.sessionsAttendance7d ?? 0,
            })}
          </span>
        ),
    },
  ]
}

export function UsageTable() {
  const t = useT()
  const locale = useLocale()
  const router = useRouter()
  const [set, setSet] = React.useState<UsageListSet>('watched')
  const [page, setPage] = React.useState(1)
  const [filters, setFilters] = React.useState<FilterValues>({})
  const [search, setSearch] = React.useState('')
  const [sorting, setSorting] = React.useState<{ id: string; desc: boolean } | null>(null)
  const [quietOnly, setQuietOnly] = React.useState(false)
  const params = usageParams(set, filters, search, sorting, page, quietOnly)
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['pilot_register-usage', params],
    queryFn: () => readUsage(params),
    retry: false,
  })
  const columns = React.useMemo(() => columnsFor(t, locale), [t, locale])
  const filterDefs = React.useMemo<FilterDef[]>(
    () =>
      set === 'watched'
        ? [
            {
              id: 'group',
              label: t('pilot_register.usage.columns.group'),
              type: 'select',
              options: GROUPS.map((group) => ({
                value: group,
                label:
                  group === STAGING_PILOT_GROUP
                    ? t('pilot_register.stagingPilot.tag')
                    : t(`pilot_register.status.${group}`),
              })),
            },
          ]
        : [],
    [t, set],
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

  const views: { set: UsageListSet; label: string }[] = [
    { set: 'watched', label: t('pilot_register.usage.views.watched') },
    { set: 'not_counted', label: t('pilot_register.usage.views.notCounted') },
  ]

  return (
    <div className="min-w-0 space-y-3">
      <DataTable<UsageListItem>
        title={t('pilot_register.usage.title')}
        titleHeadingLevel={1}
        actions={
          <div className="flex flex-wrap gap-2">
            <div className="flex flex-wrap gap-2" role="group" aria-label={t('pilot_register.usage.views.label')}>
              {views.map((view) => (
                <Button
                  key={view.set}
                  type="button"
                  variant={set === view.set ? 'default' : 'outline'}
                  aria-pressed={set === view.set}
                  data-testid={`usage-view-${view.set}`}
                  onClick={() => {
                    setSet(view.set)
                    setFilters({})
                    setQuietOnly(false)
                    setPage(1)
                  }}
                >
                  {view.label}
                </Button>
              ))}
            </div>
            {set === 'watched' ? (
              <Button
                type="button"
                variant={quietOnly ? 'default' : 'outline'}
                aria-pressed={quietOnly}
                data-testid="usage-filter-quiet"
                onClick={() => {
                  setQuietOnly(!quietOnly)
                  setPage(1)
                }}
              >
                {t('pilot_register.usage.filters.quiet')}
              </Button>
            ) : null}
            <Button asChild variant="outline">
              <Link href={USAGE_SUMMARY_HREF} data-testid="usage-compare">
                {t('pilot_register.usage.summary.open')}
              </Link>
            </Button>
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
            {t(set === 'watched' ? 'pilot_register.usage.empty' : 'pilot_register.usage.emptyNotCounted')}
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
        sortable
        manualSorting
        sorting={sorting ? [sorting] : []}
        onSortingChange={(next: Array<{ id: string; desc: boolean }>) => {
          setSorting(next[0] ?? null)
          setPage(1)
        }}
        onRowClick={(row: UsageListItem) => {
          router.push(usageDetailHref(row.pilotId))
        }}
        pagination={{
          page,
          pageSize: PAGE_SIZE,
          total: data?.total ?? 0,
          totalPages: data?.totalPages ?? 0,
          onPageChange: setPage,
        }}
      />
      <p className="text-muted-foreground text-xs" data-testid="usage-data-up-to">
        {data?.dataUpTo
          ? t('pilot_register.usage.dataUpTo', { day: formatDay(data.dataUpTo, locale) })
          : t('pilot_register.usage.noDataYet')}
      </p>
    </div>
  )
}
