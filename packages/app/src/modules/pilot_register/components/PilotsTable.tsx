'use client'
// `/backend/operator/pilots` (pilot register spec *UI* → Pilots, REQ-PR04; #993): every club of the register with its
// status, start, end, days left and latest count and tier (#994), nearest end first, with a link to the size tiers; filters status, "Ending in 30 days" and "Show not
// counted", and (phase 4, #1027) "Do usunięcia" (clubs due for deletion after a lapse) with a lapse column; search by club name or slug; a row opens the club's detail. States: loading, empty (how rows appear),
// load error with retry, no access (a session outside the operator tenant) and configuration missing (503).
import * as React from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { DataTable } from '@open-mercato/ui/backend/DataTable'
import { Button } from '@open-mercato/ui/primitives/button'
import type { FilterDef, FilterValues } from '@open-mercato/ui/backend/FilterOverlay'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { Notice, StatusTag, TableLoadError } from '@vereino/ui'
import { PILOT_STATUSES } from '../lib/status'
import {
  PILOTS_HREF,
  LAPSE_TONES,
  STATUS_TONES,
  TIERS_HREF,
  errorStatus,
  formatDay,
  readPilots,
  type PilotListParams,
  type PilotStatus,
  type PilotView,
} from './pilot-client'

const PAGE_SIZE = 50
const ENDING_WINDOW_DAYS = 30

type Translate = ReturnType<typeof useT>

export function PilotStatusTag({ status, t }: { status: PilotStatus; t: Translate }) {
  return (
    <StatusTag status={STATUS_TONES[status]} data-testid={`pilot-status-${status}`}>
      {t(`pilot_register.status.${status}`)}
    </StatusTag>
  )
}

/** The list query of the applied filters. */
export function listParams(filters: FilterValues, search: string, page: number): PilotListParams {
  const status = typeof filters.status === 'string' && filters.status ? (filters.status as PilotStatus) : undefined
  return {
    ...(status ? { status } : {}),
    ...(filters.endingSoon === true ? { endingWithinDays: ENDING_WINDOW_DAYS } : {}),
    ...(filters.dueForDeletion === true ? { lapseStage: 'due_for_deletion' as const } : {}),
    counted: filters.showNotCounted === true ? 'all' : 'true',
    ...(search.trim() ? { q: search.trim() } : {}),
    page,
    pageSize: PAGE_SIZE,
  }
}

function columnsFor(t: Translate, locale: string) {
  const dash = <span className="text-muted-foreground">—</span>
  return [
    {
      accessorKey: 'clubName',
      header: t('pilot_register.columns.club'),
      enableSorting: false,
      meta: { priority: 1 },
      cell: ({ row }: { row: { original: PilotView } }) => (
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{row.original.clubName}</span>
          {row.original.clubSlug ? (
            <span className="text-muted-foreground text-xs">{row.original.clubSlug}</span>
          ) : null}
          {row.original.counted ? null : (
            <StatusTag status="neutral" data-testid="pilot-not-counted">
              {t('pilot_register.notCounted')}
            </StatusTag>
          )}
          {row.original.stagingPilot ? (
            <StatusTag status="info" data-testid="pilot-staging-pilot">
              {t('pilot_register.stagingPilot.badge')}
            </StatusTag>
          ) : null}
        </span>
      ),
    },
    {
      accessorKey: 'status',
      header: t('pilot_register.columns.status'),
      enableSorting: false,
      meta: { priority: 1 },
      cell: ({ row }: { row: { original: PilotView } }) => <PilotStatusTag status={row.original.status} t={t} />,
    },
    {
      accessorKey: 'startDate',
      header: t('pilot_register.columns.start'),
      enableSorting: false,
      meta: { priority: 3 },
      cell: ({ row }: { row: { original: PilotView } }) => (
        <span className="whitespace-nowrap">{formatDay(row.original.startDate, locale)}</span>
      ),
    },
    {
      accessorKey: 'endDate',
      header: t('pilot_register.columns.end'),
      enableSorting: false,
      meta: { priority: 1 },
      cell: ({ row }: { row: { original: PilotView } }) => (
        <span className="whitespace-nowrap">{formatDay(row.original.endDate, locale)}</span>
      ),
    },
    {
      accessorKey: 'daysLeft',
      header: t('pilot_register.columns.daysLeft'),
      enableSorting: false,
      meta: { priority: 2 },
      cell: ({ row }: { row: { original: PilotView } }) =>
        row.original.daysLeft === null ? dash : <span className="tabular-nums">{row.original.daysLeft}</span>,
    },
    {
      accessorKey: 'lapseStage',
      header: t('pilot_register.columns.lapse'),
      enableSorting: false,
      meta: { priority: 3 },
      cell: ({ row }: { row: { original: PilotView } }) =>
        row.original.lapseStage ? (
          <StatusTag
            status={LAPSE_TONES[row.original.lapseStage]}
            data-testid={`pilot-lapse-${row.original.lapseStage}`}
          >
            {t(`pilot_register.lapse.stage.${row.original.lapseStage}`)}
          </StatusTag>
        ) : (
          dash
        ),
    },
    {
      accessorKey: 'latestCount',
      header: t('pilot_register.columns.count'),
      enableSorting: false,
      meta: { priority: 4 },
      cell: ({ row }: { row: { original: PilotView } }) =>
        row.original.latestCount === null ? dash : <span className="tabular-nums">{row.original.latestCount}</span>,
    },
    {
      accessorKey: 'latestTier',
      header: t('pilot_register.columns.tier'),
      enableSorting: false,
      meta: { priority: 4 },
      cell: ({ row }: { row: { original: PilotView } }) => row.original.latestTier ?? dash,
    },
  ]
}

export function PilotsTable() {
  const t = useT()
  const locale = useLocale()
  const router = useRouter()
  const [page, setPage] = React.useState(1)
  const [filters, setFilters] = React.useState<FilterValues>({})
  const [search, setSearch] = React.useState('')
  const params = listParams(filters, search, page)
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['pilot_register-pilots', params],
    queryFn: () => readPilots(params),
    retry: false,
  })
  const columns = React.useMemo(() => columnsFor(t, locale), [t, locale])
  const filterDefs = React.useMemo<FilterDef[]>(
    () => [
      {
        id: 'status',
        label: t('pilot_register.filters.status'),
        type: 'select',
        options: PILOT_STATUSES.map((status) => ({ value: status, label: t(`pilot_register.status.${status}`) })),
      },
      { id: 'endingSoon', label: t('pilot_register.filters.endingSoon'), type: 'checkbox' },
      { id: 'showNotCounted', label: t('pilot_register.filters.showNotCounted'), type: 'checkbox' },
      { id: 'dueForDeletion', label: t('pilot_register.filters.dueForDeletion'), type: 'checkbox' },
    ],
    [t],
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

  return (
    <DataTable<PilotView>
      title={t('pilot_register.page.title')}
      titleHeadingLevel={1}
      actions={
        <Button asChild variant="outline">
          <Link href={TIERS_HREF} data-testid="pilots-tiers-link">
            {t('pilot_register.tiers.title')}
          </Link>
        </Button>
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
        <p className="text-muted-foreground text-sm" data-testid="pilots-empty">
          {t('pilot_register.empty')}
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
      onRowClick={(row: PilotView) => {
        router.push(`${PILOTS_HREF}/${row.id}`)
      }}
      pagination={{
        page,
        pageSize: PAGE_SIZE,
        total: data?.total ?? 0,
        totalPages: data?.totalPages ?? 0,
        onPageChange: setPage,
      }}
    />
  )
}
