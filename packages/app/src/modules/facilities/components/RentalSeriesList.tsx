'use client'
// The "Series" tab of B-24 (season rentals spec REQ-SR03, the series list row of *UI and Interaction Contracts*;
// #1243): the club's season series — renter, place, pattern, period, dates left and derived status — as cards on a
// phone and a table from `md`, each opening the series page. "New season rental" comes first; the empty state
// explains that a regular renter's season is entered once.
import * as React from 'react'
import { useRouter } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { DataTable } from '@open-mercato/ui/backend/DataTable'
import { Button } from '@open-mercato/ui/primitives/button'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { StatusTag, TableLoadError } from '@vereino/ui'
import { formatCalendarDate } from '../lib/display-format'
import { ListEmptyState } from './FacilitiesControls'
import { PhoneCards } from './PhoneCards'
import { placeLabel, usePlaceOptions, type TableColumns, type Translate } from './facilities-client'
import {
  SERIES_KEY,
  fetchSeriesList,
  seriesHref,
  seriesPatternText,
  seriesStatusVariant,
  type SeriesRow,
} from './rental-series-client'

const PAGE_SIZE = 20

function buildColumns(t: Translate, names: Map<string, string>, locale: string): TableColumns<SeriesRow> {
  return [
    {
      id: 'renter',
      header: t('facilities.slot.renter'),
      enableSorting: false,
      meta: { priority: 1 },
      cell: ({ row }) => (
        <span className="flex flex-col">
          <span className="font-medium">{row.original.renterDisplayName}</span>
          <span className="text-muted-foreground text-xs">{seriesPatternText(t, row.original)}</span>
        </span>
      ),
    },
    {
      id: 'place',
      header: t('facilities.fields.place'),
      enableSorting: false,
      meta: { priority: 3 },
      cell: ({ row }) => placeLabel(t, names, row.original.placeId),
    },
    {
      id: 'period',
      header: t('facilities.rentalSeries.fields.period'),
      enableSorting: false,
      meta: { priority: 4 },
      cell: ({ row }) => (
        <span className="whitespace-nowrap tabular-nums">
          {formatCalendarDate(row.original.startsOn, locale)} – {formatCalendarDate(row.original.endsOn, locale)}
        </span>
      ),
    },
    {
      id: 'datesLeft',
      header: t('facilities.rentalSeries.fields.datesLeft'),
      enableSorting: false,
      meta: { priority: 5 },
      cell: ({ row }) => <span className="tabular-nums">{row.original.datesLeft}</span>,
    },
    {
      id: 'status',
      header: t('facilities.rentals.columns.status'),
      enableSorting: false,
      meta: { priority: 2 },
      cell: ({ row }) => (
        <StatusTag status={seriesStatusVariant(row.original.status)}>
          {t(`facilities.rentalSeries.status.${row.original.status}`)}
        </StatusTag>
      ),
    },
  ]
}

export function RentalSeriesList({ createAction }: { createAction: React.ReactNode }) {
  const t = useT()
  const locale = useLocale()
  const router = useRouter()
  const places = usePlaceOptions()
  const [page, setPage] = React.useState(1)
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: [SERIES_KEY, 'list', page],
    queryFn: () => fetchSeriesList({ page: String(page), pageSize: String(PAGE_SIZE) }),
  })
  const columns = React.useMemo(() => buildColumns(t, places.names, locale), [t, places.names, locale])
  const empty = !isLoading && !error && (data?.items.length ?? 0) === 0

  if (empty) {
    return (
      <ListEmptyState
        title={t('facilities.rentalSeries.list.emptyTitle')}
        message={t('facilities.rentalSeries.list.empty')}
        actions={createAction}
        testId="facilities-series-empty"
      />
    )
  }
  const loadError = error ? (
    <TableLoadError
      message={t('facilities.rentalSeries.errors.load')}
      retryLabel={t('facilities.common.retry')}
      onRetry={() => void refetch()}
    />
  ) : null
  const totalPages = data?.totalPages ?? 0
  return (
    <>
      <section className="flex flex-col gap-4 md:hidden" data-testid="facilities-series-phone" aria-busy={isLoading}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-semibold">{t('facilities.rentalSeries.list.title')}</h2>
          {createAction}
        </div>
        {loadError}
        {isLoading ? <p className="text-muted-foreground text-sm">{t('facilities.common.loading')}</p> : null}
        {data && !error ? (
          <PhoneCards<SeriesRow>
            columns={columns}
            rows={data.items}
            rowKey={(row) => row.id}
            href={(row) => seriesHref(row.id)}
            testId="facilities-series-card"
            label={t('facilities.rentalSeries.list.title')}
          />
        ) : null}
        {totalPages > 1 ? (
          <nav className="flex items-center justify-between gap-2" aria-label={t('facilities.common.pages')}>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={page <= 1}
              onClick={() => {
                setPage(page - 1)
              }}
            >
              {t('facilities.common.previousPage')}
            </Button>
            <span className="text-sm tabular-nums" aria-live="polite">
              {t('facilities.common.pageOf', { page: String(page), pages: String(totalPages) })}
            </span>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={page >= totalPages}
              onClick={() => {
                setPage(page + 1)
              }}
            >
              {t('facilities.common.nextPage')}
            </Button>
          </nav>
        ) : null}
      </section>
      <div
        className="relative hidden max-w-full min-w-0 overflow-x-auto md:block"
        data-testid="facilities-series-table"
      >
        <DataTable<SeriesRow>
          title={t('facilities.rentalSeries.list.title')}
          titleHeadingLevel={2}
          entityId="facilities:rental_series"
          extensionTableId="facilities.rental_series"
          actions={createAction}
          columns={columns}
          data={data?.items ?? []}
          isLoading={isLoading}
          error={loadError}
          onRowClick={(row: SeriesRow) => {
            router.push(seriesHref(row.id))
          }}
          pagination={{
            page,
            pageSize: PAGE_SIZE,
            total: data?.total ?? 0,
            totalPages,
            onPageChange: setPage,
          }}
        />
      </div>
    </>
  )
}
