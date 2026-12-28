'use client'
// The phone layout of the B-33 handover history (#2009): below `md` one card per handover instead of the seven-column
// table, whose state column lay off-screen behind a sideways scroll at 320 px. The card shows the same number, state
// (with a rejection's reason), collector, time, receipts, receiver and amount, with the table's test ids, and a pager of
// its own. From `md` the `DataTable` in `CashCustodyPage` shows the same data; one layout is in the DOM at a time.
import type * as React from 'react'
import Link from 'next/link'
import { Button } from '@open-mercato/ui/primitives/button'
import { StatusTag, TableLoadError } from '@vereino/ui'
import { formatMoney, personName, type Translate } from '../client-helpers'
import type { HandoverRow } from './cash-custody-client'

const STATUS_TONES = {
  pending: 'warning',
  confirmed: 'success',
  settled: 'success',
  rejected: 'error',
  withdrawn: 'neutral',
} as const

/** The state of a handover: "Settled without the collector" for a treasurer's own one, and a rejection's reason. */
export function HandoverState({ row, t }: { row: HandoverRow; t: Translate }) {
  const { status, sentByCollector, rejectionReason } = row
  const key = status === 'confirmed' && !sentByCollector ? 'settled' : status
  return (
    <span className="flex min-w-0 flex-col items-start gap-0.5" data-testid="handover-status" data-status={key}>
      <StatusTag status={STATUS_TONES[key]}>{t(`payments.cashCustody.history.status.${key}`)}</StatusTag>
      {status === 'rejected' && rejectionReason ? (
        <span className="text-muted-foreground text-sm break-words">{rejectionReason}</span>
      ) : null}
    </span>
  )
}

/** The collector's name, a link to their record unless the caller opens no people record (DD-33, #245). */
export function HandoverCollector({ row, t, linkPersons }: { row: HandoverRow; t: Translate; linkPersons: boolean }) {
  const name = personName(row.collector) || t('payments.cashCustody.unknownPerson')
  if (!linkPersons) return <>{name}</>
  return (
    <Link
      className="underline-offset-4 hover:underline"
      href={`/backend/people/persons/${encodeURIComponent(row.collectorPersonId)}`}
    >
      {name}
    </Link>
  )
}

function Detail({ label, wide, children }: { label: string; wide?: boolean; children: React.ReactNode }) {
  return (
    <div className={wide ? 'col-span-2 flex min-w-0 flex-col gap-0.5' : 'flex min-w-0 flex-col gap-0.5'}>
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  )
}

function HandoverCard({
  row,
  t,
  locale,
  linkPersons,
}: {
  row: HandoverRow
  t: Translate
  locale: string
  linkPersons: boolean
}) {
  return (
    <li
      className="border-border bg-card flex min-w-0 flex-col gap-3 rounded-lg border p-4 break-words"
      data-testid="handover-card"
    >
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
        <span className="text-base font-medium" data-testid="handover-number">
          {row.number}
        </span>
        <HandoverState row={row} t={t} />
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
        <Detail label={t('payments.cashCustody.history.columns.from')}>
          <HandoverCollector row={row} t={t} linkPersons={linkPersons} />
        </Detail>
        <Detail label={t('payments.cashCustody.history.columns.amount')}>
          <span className="font-medium tabular-nums">{formatMoney(row.amount, locale)}</span>
        </Detail>
        <Detail label={t('payments.cashCustody.history.columns.when')}>
          {new Date(row.createdAt).toLocaleString(locale)}
        </Detail>
        <Detail label={t('payments.cashCustody.history.columns.receivedBy')}>
          {row.receivedBy ? personName(row.receivedBy) : <span className="text-muted-foreground">—</span>}
        </Detail>
        <Detail label={t('payments.cashCustody.history.columns.receipts')} wide>
          {row.receiptNumbers.join(', ')}
        </Detail>
      </dl>
    </li>
  )
}

export function HandoverCards({
  rows,
  t,
  locale,
  linkPersons,
  isLoading,
  failed,
  onRetry,
  page,
  totalPages,
  onPageChange,
}: {
  rows: readonly HandoverRow[]
  t: Translate
  locale: string
  linkPersons: boolean
  isLoading: boolean
  failed: boolean
  onRetry: () => void
  page: number
  totalPages: number
  onPageChange: (page: number) => void
}) {
  return (
    <div className="flex flex-col gap-3 px-1 sm:px-2" aria-busy={isLoading}>
      <h2 className="text-lg font-semibold">{t('payments.cashCustody.history.title')}</h2>
      {failed ? (
        <TableLoadError
          message={t('payments.cashCustody.errors.history')}
          retryLabel={t('payments.common.retry')}
          onRetry={onRetry}
        />
      ) : null}
      {isLoading ? <p className="text-muted-foreground text-sm">{t('payments.cash.loading')}</p> : null}
      {rows.length > 0 ? (
        <ul
          className="flex flex-col gap-3"
          aria-label={t('payments.cashCustody.history.title')}
          data-testid="handover-cards"
        >
          {rows.map((row) => (
            <HandoverCard key={row.id} row={row} t={t} locale={locale} linkPersons={linkPersons} />
          ))}
        </ul>
      ) : null}
      {totalPages > 1 ? (
        <nav
          className="flex items-center justify-between gap-2"
          aria-label={t('payments.cashCustody.history.pages')}
          data-testid="handover-cards-pager"
        >
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={page <= 1}
            onClick={() => {
              onPageChange(page - 1)
            }}
          >
            {t('payments.charges.cards.previousPage')}
          </Button>
          <span className="text-sm tabular-nums" aria-live="polite">
            {t('payments.charges.cards.pageOf', { page: String(page), pages: String(totalPages) })}
          </span>
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={page >= totalPages}
            onClick={() => {
              onPageChange(page + 1)
            }}
          >
            {t('payments.charges.cards.nextPage')}
          </Button>
        </nav>
      ) : null}
    </div>
  )
}
