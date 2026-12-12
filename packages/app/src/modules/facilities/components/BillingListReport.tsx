'use client'
// `/backend/facilities/reports/billing` — "Billing list" (season rentals spec REQ-SR07, J-SR03, the billing list row of
// *UI*; #1244): for a month, from `GET /api/facilities/reports/billing` — per renter the billing details, the owed
// rentals of the month (confirmed, done, cancelled late, no-show) with their state, and the total, paid and open sums;
// "Only renters who need an invoice" filters it, "Download CSV" gives the same list to whoever issues the documents
// for the place's owner. Vereino issues no invoices. Phone-first: the table turns into cards below `md`. The heading of
// a season series links to its page only for a viewer with `facilities.rentals.manage` (that page's feature); a
// treasurer with `facilities.reports.view` alone sees it as plain text (owner decision on #1350).
import * as React from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { DataTable } from '@open-mercato/ui/backend/DataTable'
import { readApiResultOrThrow } from '@open-mercato/ui/backend/utils/apiCall'
import { Alert } from '@open-mercato/ui/primitives/alert'
import { Button } from '@open-mercato/ui/primitives/button'
import { Checkbox } from '@open-mercato/ui/primitives/checkbox'
import { EmptyState } from '@open-mercato/ui/primitives/empty-state'
import { Label } from '@open-mercato/ui/primitives/label'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { useOrganizationScopeVersion } from '@open-mercato/shared/lib/frontend/useOrganizationScope'
import { StatusTag, useClubToday } from '@vereino/ui'
import {
  rentalsBySeries,
  type BillingList,
  type BillingListItem,
  type BillingListRental,
  type BillingSeries,
} from '../lib/billing'
import { formatCalendarDate, formatRentalSlot } from '../lib/display-format'
import { presetPeriod, shiftPeriod } from '../lib/owner-report'
import { codedMessage, useRentalsManage, type TableColumns, type Translate } from './facilities-client'
import { PhoneCards } from './PhoneCards'
import { seriesHref } from './rental-series-client'
import { rentalStatusLabel, rentalStatusVariant } from './rentals-client'

function reportUrl(query: { month: string; needsInvoice: boolean; format?: 'csv' }): string {
  const params = new URLSearchParams({ month: query.month })
  if (query.needsInvoice) params.set('needsInvoice', 'true')
  if (query.format) params.set('format', query.format)
  return `/api/facilities/reports/billing?${params.toString()}`
}

function formatMoney(minor: number, currency: string, locale: string): string {
  return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(minor / 100)
}

/** `2028-02` as "February 2028" in the user's language. */
function monthLabel(month: string, locale: string): string {
  const [year, value] = month.split('-').map(Number)
  return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(Date.UTC(year, value - 1, 1)),
  )
}

function BillingDetailsCell({ item, t }: { item: BillingListItem; t: Translate }) {
  const billing = item.billing
  if (!billing) {
    return <span className="text-muted-foreground text-sm">{t('facilities.billing.list.noDetails')}</span>
  }
  return (
    <div className="flex flex-col gap-0.5 text-sm" data-testid="billing-list-details">
      {billing.billingName ? <span className="font-medium">{billing.billingName}</span> : null}
      {billing.billingAddress ? <span className="whitespace-pre-line">{billing.billingAddress}</span> : null}
      {billing.billingTaxId ? (
        <span className="tabular-nums">{t('facilities.billing.list.taxId', { taxId: billing.billingTaxId })}</span>
      ) : null}
      {billing.needsInvoice ? (
        <span>
          <StatusTag status="info">{t('facilities.billing.list.needsInvoice')}</StatusTag>
        </span>
      ) : null}
    </div>
  )
}

function RentalLines({
  rentals,
  list,
  t,
  locale,
  money,
}: {
  rentals: BillingListRental[]
  list: BillingList
  t: Translate
  locale: string
  money: (value: number) => string
}) {
  return (
    <ul className="flex flex-col gap-1 text-sm">
      {rentals.map((rental) => (
        <li key={rental.id} className="flex flex-wrap items-center gap-2">
          <span className="whitespace-nowrap tabular-nums">
            {formatRentalSlot(rental.start, rental.end, list.timeZone, locale)}
          </span>
          <span className="tabular-nums">{money(rental.amount)}</span>
          <StatusTag status={rentalStatusVariant(rental.status)}>{rentalStatusLabel(t, rental.status)}</StatusTag>
          <StatusTag status={rental.paid ? 'success' : 'warning'}>
            {t(rental.paid ? 'facilities.billing.list.paid' : 'facilities.billing.list.open')}
          </StatusTag>
        </li>
      ))}
    </ul>
  )
}

function seriesHeading(series: BillingSeries, t: Translate, locale: string): string {
  return series.startsOn && series.endsOn
    ? t('facilities.billing.list.series', {
        from: formatCalendarDate(series.startsOn, locale),
        to: formatCalendarDate(series.endsOn, locale),
      })
    : t('facilities.rentalSeries.record.pageTitle')
}

/** An item's rentals; with a season series among them, grouped under the series they are dates of (#1302). */
function RentalsCell({
  item,
  list,
  t,
  locale,
  money,
  linkSeries,
}: {
  item: BillingListItem
  list: BillingList
  t: Translate
  locale: string
  money: (value: number) => string
  linkSeries: boolean
}) {
  const groups = rentalsBySeries(item.rentals)
  if (groups.every((group) => !group.series))
    return <RentalLines rentals={item.rentals} list={list} t={t} locale={locale} money={money} />
  return (
    <div className="flex flex-col gap-2">
      {groups.map((group) => (
        <div key={group.series?.id ?? 'one-off'} className="flex flex-col gap-1">
          {group.series ? (
            linkSeries ? (
              <Link
                className="text-sm font-medium underline"
                href={seriesHref(group.series.id)}
                data-testid="billing-list-series"
              >
                {seriesHeading(group.series, t, locale)}
              </Link>
            ) : (
              <span className="text-sm font-medium" data-testid="billing-list-series">
                {seriesHeading(group.series, t, locale)}
              </span>
            )
          ) : (
            <span className="text-sm font-medium">{t('facilities.billing.list.oneOff')}</span>
          )}
          <RentalLines rentals={group.rentals} list={list} t={t} locale={locale} money={money} />
        </div>
      ))}
    </div>
  )
}

function columns(t: Translate, locale: string, list: BillingList, linkSeries: boolean): TableColumns<BillingListItem> {
  const money = (value: number) => formatMoney(value, list.currency, locale)
  return [
    {
      id: 'renter',
      header: t('facilities.billing.list.columns.renter'),
      enableSorting: false,
      meta: { priority: 1 },
      cell: ({ row }) => (
        <span className="font-medium" data-testid="billing-list-renter">
          {row.original.renter.name}
        </span>
      ),
    },
    {
      id: 'billing',
      header: t('facilities.billing.list.columns.billing'),
      enableSorting: false,
      meta: { priority: 1 },
      cell: ({ row }) => <BillingDetailsCell item={row.original} t={t} />,
    },
    {
      id: 'rentals',
      header: t('facilities.billing.list.columns.rentals'),
      enableSorting: false,
      meta: { priority: 2 },
      cell: ({ row }) => (
        <RentalsCell item={row.original} list={list} t={t} locale={locale} money={money} linkSeries={linkSeries} />
      ),
    },
    {
      id: 'total',
      header: t('facilities.billing.list.columns.total'),
      enableSorting: false,
      meta: { priority: 1 },
      cell: ({ row }) => (
        <div className="flex flex-col text-sm tabular-nums" data-testid="billing-list-total">
          <span className="font-medium">{money(row.original.total)}</span>
          <span className="text-muted-foreground">
            {t('facilities.billing.list.paidOpen', { paid: money(row.original.paid), open: money(row.original.open) })}
          </span>
        </div>
      ),
    },
  ]
}

export function BillingListReport() {
  const t = useT()
  const today = useClubToday()
  const locale = useLocale()
  const scopeVersion = useOrganizationScopeVersion()
  const linkSeries = useRentalsManage()
  const [period, setPeriod] = React.useState(() => presetPeriod('month', today))
  const [needsInvoice, setNeedsInvoice] = React.useState(false)
  const month = period.from.slice(0, 7)

  const { data, isLoading, error } = useQuery({
    queryKey: ['facilities-billing-list', month, needsInvoice, scopeVersion],
    queryFn: () => readApiResultOrThrow<BillingList>(reportUrl({ month, needsInvoice })),
  })
  const tableColumns = React.useMemo(
    () => (data ? columns(t, locale, data, linkSeries) : []),
    [t, locale, data, linkSeries],
  )

  const filters = (
    <div className="flex flex-wrap items-center gap-3">
      <div className="flex items-center gap-1">
        <Button
          type="button"
          variant="outline"
          className="min-h-11 min-w-11"
          aria-label={t('facilities.reports.owner.previous')}
          onClick={() => {
            setPeriod(shiftPeriod('month', period.from, -1))
          }}
          data-testid="billing-list-previous"
        >
          ‹
        </Button>
        <span className="min-w-40 px-2 text-center text-sm" data-testid="billing-list-month" aria-live="polite">
          {monthLabel(month, locale)}
        </span>
        <Button
          type="button"
          variant="outline"
          className="min-h-11 min-w-11"
          aria-label={t('facilities.reports.owner.next')}
          onClick={() => {
            setPeriod(shiftPeriod('month', period.from, 1))
          }}
          data-testid="billing-list-next"
        >
          ›
        </Button>
      </div>
      <div className="flex min-h-11 items-center gap-2">
        <Checkbox
          id="billing-list-needs-invoice"
          checked={needsInvoice}
          onCheckedChange={(value) => {
            setNeedsInvoice(value === true)
          }}
          data-testid="billing-list-needs-invoice"
        />
        <Label htmlFor="billing-list-needs-invoice">{t('facilities.billing.list.onlyInvoice')}</Label>
      </div>
    </div>
  )

  const exportAction = (
    <Button asChild variant="outline">
      <a href={reportUrl({ month, needsInvoice, format: 'csv' })} download data-testid="billing-list-export">
        {t('facilities.billing.list.export')}
      </a>
    </Button>
  )

  let body: React.ReactNode
  if (error) {
    body = (
      <Alert style="light" status="error" data-testid="billing-list-error">
        {codedMessage(error, t) ?? t('facilities.billing.list.errors.load')}
      </Alert>
    )
  } else if (isLoading || !data) {
    body = (
      <p className="text-muted-foreground text-sm" data-testid="billing-list-loading">
        {t('facilities.common.loading')}
      </p>
    )
  } else if (data.items.length === 0) {
    body = (
      <div data-testid="billing-list-empty">
        <EmptyState title={t('facilities.billing.list.empty')} />
      </div>
    )
  } else {
    const money = (value: number) => formatMoney(value, data.currency, locale)
    body = (
      <div className="flex flex-col gap-3">
        <p className="text-sm tabular-nums" data-testid="billing-list-totals">
          {t('facilities.billing.list.totals', {
            count: String(data.total),
            amount: money(data.totals.amount),
            paid: money(data.totals.paid),
            open: money(data.totals.open),
          })}
        </p>
        <PhoneCards<BillingListItem>
          columns={tableColumns}
          rows={data.items}
          rowKey={(item) => item.key}
          testId="billing-list-card"
          label={t('facilities.billing.list.title')}
        />
        <div className="hidden md:block" data-testid="billing-list-table">
          <DataTable<BillingListItem> columns={tableColumns} data={data.items} disableRowClick />
        </div>
      </div>
    )
  }

  return (
    <section className="flex flex-col gap-4" data-testid="billing-list-report">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold">{t('facilities.billing.list.title')}</h1>
          <p className="text-muted-foreground text-sm">{t('facilities.billing.list.subtitle')}</p>
        </div>
        {exportAction}
      </div>
      {filters}
      {body}
    </section>
  )
}
