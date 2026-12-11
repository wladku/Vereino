'use client'
// `/backend/facilities/rentals/series/[id]` — a season series (season rentals spec REQ-SR03, REQ-SR04, J-SR02, the
// series page row of *UI and Interaction Contracts*; #1243): the pattern, the renter and contact, the billing details
// (REQ-SR06), the derived status, the total and the amount still open, and every date with its status and charge state, each opening its rental page.
// "Cancel from date" asks for the first date to cancel, says how many dates are free and how many late, and cancels
// them in one action; the renter gets one e-mail. A second staff member's cancel that finds nothing left answers 409.
// The `phone` variant is the facility attendant's `/club/facility/rentals/series/[id]` (owner decision on #1313, D-029):
// the same read and "Cancel from date", the back link to the Rentals tab and each date opening its phone rental page;
// the route answers no billing details to the attendant, and a series outside their places answers 403.
import * as React from 'react'
import Link from 'next/link'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { Button } from '@open-mercato/ui/primitives/button'
import { Dialog, DialogFooter, DialogHeader, DialogTitle } from '@open-mercato/ui/primitives/dialog'
import { DialogContent } from '@/components/ui/dialog'
import { Input } from '@open-mercato/ui/primitives/input'
import { Label } from '@open-mercato/ui/primitives/label'
import { Textarea } from '@open-mercato/ui/primitives/textarea'
import { AccessDeniedMessage } from '@open-mercato/ui/backend/detail'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { StatusTag, TableLoadError } from '@vereino/ui'
import { formatCalendarDate, formatMoney, formatRentalSlot } from '../lib/display-format'
import { codedMessage, errorMessage, placeLabel, usePlaceOptions } from './facilities-client'
import {
  RENTALS_KEY,
  cancellationIsLate,
  chargeStateVariant,
  clubDateOf,
  rentalHref,
  rentalStatusLabel,
  rentalStatusVariant,
  useRentalTimeZone,
} from './rentals-client'
import {
  SERIES_KEY,
  SERIES_TAB_HREF,
  cancelSeriesFrom,
  fetchSeries,
  seriesPatternText,
  seriesStatusVariant,
  type SeriesDetail,
} from './rental-series-client'
import { clubRentalHref, facilityHref } from './club-facility/facility-client'

const HOLDING = new Set(['requested', 'confirmed'])

/** The dates "cancel from" would take on `fromDate`, split into free and late by their stored deadline. */
function cancelPreview(series: SeriesDetail, fromDate: string, timeZone: string, now: Date) {
  const chosen = series.dates.filter(
    (date) => HOLDING.has(date.status) && clubDateOf(date.startsAt, timeZone) >= fromDate,
  )
  const late = chosen.filter((date) => cancellationIsLate(date.cancellationDeadline, now)).length
  return { total: chosen.length, late, free: chosen.length - late }
}

export function RentalSeriesRecord({ id, variant = 'panel' }: { id: string; variant?: 'panel' | 'phone' }) {
  const phone = variant === 'phone'
  const backHref = phone ? facilityHref(null, 'rentals') : SERIES_TAB_HREF
  const backKey = phone ? 'facilities.facility.rental.back' : 'facilities.rentalSeries.record.back'
  const dateHref = phone ? clubRentalHref : rentalHref
  const t = useT()
  const locale = useLocale()
  const ids = React.useId()
  const timeZone = useRentalTimeZone()
  const places = usePlaceOptions()
  const queryClient = useQueryClient()
  const [open, setOpen] = React.useState(false)
  const [fromDate, setFromDate] = React.useState('')
  const [reason, setReason] = React.useState('')
  const [pending, setPending] = React.useState(false)
  const [problem, setProblem] = React.useState<string | null>(null)
  const query = useQuery({
    queryKey: [SERIES_KEY, 'detail', id],
    queryFn: () => fetchSeries(id),
    retry: false,
  })
  const series = query.data

  if (query.isLoading) {
    return <p data-testid="facilities-series-loading">{t('facilities.common.loading')}</p>
  }
  if (series === null) return <AccessDeniedMessage label={t('facilities.rentalSeries.record.denied')} />
  if (query.error || !series) {
    const notFound = (query.error as { status?: number } | null)?.status === 404
    return notFound ? (
      <div className="flex flex-col gap-3" data-testid="facilities-series-not-found">
        <p>{t('facilities.rentalSeries.record.notFound')}</p>
        <Link className="underline" href={backHref}>
          {t(backKey)}
        </Link>
      </div>
    ) : (
      <TableLoadError
        message={t('facilities.rentalSeries.errors.load')}
        retryLabel={t('facilities.common.retry')}
        onRetry={() => void query.refetch()}
      />
    )
  }

  const preview = fromDate ? cancelPreview(series, fromDate, timeZone, new Date()) : null
  const holdingLeft = series.dates.some((date) => HOLDING.has(date.status))

  const submit = async () => {
    if (!fromDate) return
    setPending(true)
    setProblem(null)
    try {
      const result = await cancelSeriesFrom(
        series.id,
        { fromDate, reason: reason.trim() || null },
        t('facilities.rentalSeries.errors.cancel'),
      )
      setOpen(false)
      flash(
        result.warnings.length > 0
          ? t('facilities.rentalSeries.cancel.doneWithPaid', {
              count: result.cancelled.length,
              paid: result.warnings.length,
            })
          : t('facilities.rentalSeries.cancel.done', { count: result.cancelled.length }),
        result.warnings.length > 0 ? 'warning' : 'success',
      )
      await queryClient.invalidateQueries({ queryKey: [SERIES_KEY] })
      await queryClient.invalidateQueries({ queryKey: [RENTALS_KEY] })
    } catch (error: unknown) {
      setProblem(codedMessage(error, t) ?? errorMessage(error, t('facilities.rentalSeries.errors.cancel')))
      await query.refetch()
    } finally {
      setPending(false)
    }
  }

  return (
    <div className="flex flex-col gap-6" data-testid="facilities-series-record">
      <div className="flex flex-col gap-2">
        <Link
          className="text-muted-foreground flex min-h-11 items-center text-sm underline"
          href={backHref}
          data-testid="facilities-series-back"
        >
          {t(backKey)}
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-xl font-semibold">
            {t('facilities.rentalSeries.record.title', { renter: series.renterDisplayName })}
          </h1>
          <StatusTag status={seriesStatusVariant(series.status)}>
            <span data-testid="facilities-series-status">{t(`facilities.rentalSeries.status.${series.status}`)}</span>
          </StatusTag>
        </div>
      </div>

      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2" data-testid="facilities-series-facts">
        <div>
          <dt className="text-muted-foreground text-xs">{t('facilities.fields.place')}</dt>
          <dd>{placeLabel(t, places.names, series.placeId)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-xs">{t('facilities.rentalSeries.fields.pattern')}</dt>
          <dd>{seriesPatternText(t, series)}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-xs">{t('facilities.rentalSeries.fields.period')}</dt>
          <dd className="tabular-nums">
            {formatCalendarDate(series.startsOn, locale)} – {formatCalendarDate(series.endsOn, locale)}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-xs">{t('facilities.rentals.fields.contact')}</dt>
          <dd>
            {[series.contactName, series.contactPhone, series.contactEmail].filter(Boolean).join(' · ') ||
              t('facilities.common.empty')}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-xs">{t('facilities.rentalSeries.fields.total')}</dt>
          <dd className="tabular-nums" data-testid="facilities-series-total">
            {formatMoney(series.totals.total, series.currency, locale)}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground text-xs">{t('facilities.rentalSeries.fields.open')}</dt>
          <dd className="tabular-nums" data-testid="facilities-series-open">
            {formatMoney(series.totals.open, series.currency, locale)}
          </dd>
        </div>
        {series.exdates.length > 0 ? (
          <div className="sm:col-span-2">
            <dt className="text-muted-foreground text-xs">{t('facilities.rentalSeries.fields.exdates')}</dt>
            <dd className="tabular-nums">
              {series.exdates.map((date) => formatCalendarDate(date, locale)).join(', ')}
            </dd>
          </div>
        ) : null}
        {series.notes ? (
          <div className="sm:col-span-2">
            <dt className="text-muted-foreground text-xs">{t('facilities.rentals.fields.notes')}</dt>
            <dd className="whitespace-pre-line">{series.notes}</dd>
          </div>
        ) : null}
        {series.billingName || series.billingAddress || series.billingTaxId || series.needsInvoice ? (
          <div className="sm:col-span-2" data-testid="facilities-series-billing">
            <dt className="text-muted-foreground text-xs">{t('facilities.billing.list.columns.billing')}</dt>
            <dd>
              {[
                series.billingName,
                series.billingAddress,
                series.billingTaxId ? t('facilities.billing.list.taxId', { taxId: series.billingTaxId }) : null,
                series.needsInvoice ? t('facilities.billing.list.needsInvoice') : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </dd>
          </div>
        ) : null}
      </dl>

      {holdingLeft ? (
        <div>
          <Button
            type="button"
            variant="destructive-outline"
            className="min-h-11"
            data-testid="facilities-series-cancel-from"
            onClick={() => {
              setFromDate('')
              setReason('')
              setProblem(null)
              setOpen(true)
            }}
          >
            {t('facilities.rentalSeries.actions.cancelFrom')}
          </Button>
        </div>
      ) : null}
      {problem && !open ? (
        <p className="text-destructive text-sm" role="alert" data-testid="facilities-series-cancel-problem">
          {problem}
        </p>
      ) : null}

      <section className="flex flex-col gap-2">
        <h2 className="text-base font-semibold">
          {t('facilities.rentalSeries.record.dates', { count: series.dates.length })}
        </h2>
        <ul className="flex flex-col gap-2" data-testid="facilities-series-dates">
          {series.dates.map((date) => (
            <li key={date.rentalId}>
              <Link
                href={dateHref(date.rentalId)}
                className="border-border hover:bg-muted flex min-h-11 flex-wrap items-center justify-between gap-2 rounded-md border p-3"
                data-testid={`facilities-series-rental-${date.rentalId}`}
              >
                <span className="font-medium tabular-nums">
                  {formatRentalSlot(date.startsAt, date.endsAt, timeZone, locale)}
                </span>
                <span className="flex flex-wrap items-center gap-2">
                  <span className="tabular-nums">{formatMoney(date.amount, series.currency, locale)}</span>
                  <StatusTag status={rentalStatusVariant(date.status)}>{rentalStatusLabel(t, date.status)}</StatusTag>
                  {date.chargeState !== 'none' ? (
                    <StatusTag status={chargeStateVariant(date.chargeState)}>
                      {t(`facilities.rentals.chargeState.${date.chargeState}`)}
                    </StatusTag>
                  ) : null}
                  {date.needsReschedule ? (
                    <StatusTag status="warning">{t('facilities.rentals.flags.needsReschedule')}</StatusTag>
                  ) : null}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent data-testid="facilities-series-cancel-dialog">
          <DialogHeader>
            <DialogTitle>{t('facilities.rentalSeries.cancel.title')}</DialogTitle>
          </DialogHeader>
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault()
              void submit()
            }}
          >
            <div className="flex flex-col gap-1">
              <Label htmlFor={`${ids}-from`}>{t('facilities.rentalSeries.cancel.fromDate')}</Label>
              <Input
                id={`${ids}-from`}
                type="date"
                value={fromDate}
                min={series.startsOn}
                max={series.endsOn}
                disabled={pending}
                data-testid="facilities-series-cancel-date"
                onChange={(event) => {
                  setFromDate(event.target.value)
                }}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor={`${ids}-reason`}>{t('facilities.rentalSeries.cancel.reason')}</Label>
              <Textarea
                id={`${ids}-reason`}
                rows={2}
                maxLength={500}
                value={reason}
                disabled={pending}
                onChange={(event) => {
                  setReason(event.target.value)
                }}
              />
            </div>
            <p aria-live="polite" className="text-sm" data-testid="facilities-series-cancel-preview">
              {preview
                ? preview.total === 0
                  ? t('facilities.rentalSeries.cancel.none')
                  : t('facilities.rentalSeries.cancel.preview', {
                      total: preview.total,
                      free: preview.free,
                      late: preview.late,
                    })
                : t('facilities.rentalSeries.cancel.pick')}
            </p>
            {problem ? (
              <p className="text-destructive text-sm" role="alert">
                {problem}
              </p>
            ) : null}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                disabled={pending}
                onClick={() => {
                  setOpen(false)
                }}
              >
                {t('facilities.common.cancel')}
              </Button>
              <Button
                type="submit"
                variant="destructive"
                className="min-h-11"
                disabled={pending || !preview || preview.total === 0}
                data-testid="facilities-series-cancel-confirm"
              >
                {pending ? t('facilities.common.saving') : t('facilities.rentalSeries.cancel.confirm')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
