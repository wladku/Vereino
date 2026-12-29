'use client'
// The phone layout of B-21 Charges (#1983): below `md` one card per charge, so the treasurer sees who owes what —
// the person, the fee, the period, the amount, what remains, the due date with the overdue marker and the status —
// without a sideways scroll. The card's heading is a link to the charge (B-22). From `md` the `DataTable` columns show
// the same data; the list's search, filters, perspectives and pager stay the table's own (`ChargesTable`).
import type * as React from 'react'
import Link from 'next/link'
import { Button } from '@open-mercato/ui/primitives/button'
import { TableLoadError } from '@vereino/ui'
import { payerDisplayName, remainingShown } from '../lib/charge-ledger'
import { ChargeStatusBadge } from './ChargeStatusBadge'
import { OverdueBadge } from './ChargeOverdueBadge'
import { chargeHref, chargePeriodText, formatMoney, personName, type ChargeRow, type Translate } from './client-helpers'

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  )
}

function ChargeCard({ row, t, locale }: { row: ChargeRow; t: Translate; locale: string }) {
  const dash = <span className="text-muted-foreground">—</span>
  const name = personName(row.person) || payerDisplayName(row) || row.description || ''
  return (
    <li
      className="border-border bg-card flex min-w-0 flex-col gap-3 rounded-lg border p-4 break-words"
      data-testid="charge-card"
    >
      <Link
        href={chargeHref(row.id)}
        className="flex min-h-11 min-w-0 flex-col underline-offset-4 hover:underline"
        data-testid="charge-card-open"
      >
        <span className="text-base font-medium">{name}</span>
        {row.description && row.description !== name ? (
          <span className="text-muted-foreground text-sm">{row.description}</span>
        ) : null}
      </Link>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
        <Detail label={t('payments.charges.columns.period')}>{chargePeriodText(t, row, locale) || dash}</Detail>
        <Detail label={t('payments.charges.columns.status')}>
          <ChargeStatusBadge status={row.status} t={t} />
        </Detail>
        <Detail label={t('payments.charges.columns.amountDue')}>
          <span className="flex flex-col">
            <span>{formatMoney(row.amountDue, locale)}</span>
            {row.discountAmount > 0 ? (
              <span className="text-muted-foreground text-xs">
                −{formatMoney(row.discountAmount, locale)} {row.discountRuleName ?? ''}
              </span>
            ) : null}
          </span>
        </Detail>
        <Detail label={t('payments.charges.columns.remaining')}>
          <span className="font-medium">
            {remainingShown(row.status) ? formatMoney(row.remaining ?? 0, locale) : dash}
          </span>
        </Detail>
        <Detail label={t('payments.charges.columns.dueDate')}>
          <span className="flex flex-wrap items-center gap-1">
            {row.dueDate ?? dash}
            {row.overdue ? <OverdueBadge t={t} /> : null}
          </span>
        </Detail>
        {row.payerMissing ? (
          <Detail label={t('payments.charges.columns.payer')}>
            <span className="text-status-warning-text font-medium" data-testid="charge-payer-missing">
              {t('payments.charges.payerMissing')}
            </span>
          </Detail>
        ) : null}
      </dl>
    </li>
  )
}

export function ChargeCards({
  rows,
  t,
  locale,
  isLoading,
  failed,
  onRetry,
  page,
  totalPages,
  onPageChange,
}: {
  rows: readonly ChargeRow[]
  t: Translate
  locale: string
  isLoading: boolean
  failed: boolean
  onRetry: () => void
  page: number
  totalPages: number
  onPageChange: (page: number) => void
}) {
  if (failed) {
    return (
      <TableLoadError
        message={t('payments.charges.errors.load')}
        retryLabel={t('payments.common.retry')}
        onRetry={onRetry}
      />
    )
  }
  if (isLoading) return <p className="text-muted-foreground text-sm">{t('payments.charges.cards.loading')}</p>
  if (rows.length === 0) {
    return (
      <p className="text-muted-foreground text-sm" data-testid="charge-cards-empty">
        {t('payments.charges.empty')}
      </p>
    )
  }
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-3" aria-label={t('payments.charges.title')} data-testid="charge-cards">
        {rows.map((row) => (
          <ChargeCard key={row.id} row={row} t={t} locale={locale} />
        ))}
      </ul>
      {totalPages > 1 ? (
        <nav
          className="flex items-center justify-between gap-2"
          aria-label={t('payments.charges.cards.pages')}
          data-testid="charge-cards-pager"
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
