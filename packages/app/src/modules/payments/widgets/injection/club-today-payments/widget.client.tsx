'use client'
// The body of the "Payments" tile on `/club` — Today (README M-02; payments spec REQ-012, REQ-002; issue #111
// E07-S04): the open total with the nearest due date, the number of open charges (#1545) and "Pay" (an overdue
// marker when that date has passed), "Everything is paid", or "The guardian pays" for an adult participant whose charges someone else pays; since #298
// "{child}: paid by {first name}" for each ward another guardian pays, instead of a false "Everything is paid"
// (DD-C06). It renders
// inside `people`'s tile link to `/club/payments`, which `people` shows only when the R10 gate allows it, so a minor
// never mounts it. A failed read falls back to the tile's plain description.
import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { MemberSkeleton, StatusTag } from '@vereino/ui'
import { formatDueDate, formatZloty } from '../../../lib/charge-ledger'
import { pluralFormOf } from '../../../components/client-helpers'

type Summary =
  | { state: 'due'; openTotal: number; openCount: number; nearestDueDate: string; overdue: boolean }
  | { state: 'paid' }
  | { state: 'guardian_pays' }
  | { state: 'other_pays'; payerFirstName: string; otherPayers: { wardFirstName: string; payerFirstName: string }[] }

export const MY_PAYMENTS_SUMMARY_QUERY_KEY = ['payments-my-summary'] as const

export default function ClubTodayPaymentsWidget() {
  const t = useT()
  const locale = useLocale()
  const summary = useQuery({
    queryKey: MY_PAYMENTS_SUMMARY_QUERY_KEY,
    queryFn: async (): Promise<Summary> => {
      const call = await apiCall<Summary>('/api/payments/my-charges/summary')
      if (!call.ok || !call.result) throw new Error(String(call.status))
      return call.result
    },
    retry: false,
  })
  const muted = 'text-muted-foreground max-w-prose text-sm'
  if (summary.isPending) {
    return <MemberSkeleton shape="rows" count={1} label={t('payments.club.tile.loading')} />
  }
  if (!summary.data) {
    return <span className={muted}>{t('payments.club.tile.description')}</span>
  }
  const data = summary.data
  if (data.state === 'paid') {
    return (
      <span className="text-sm" data-testid="club-tile-payments-state" data-state="paid">
        {t('payments.club.tile.paid')}
      </span>
    )
  }
  if (data.state === 'guardian_pays') {
    return (
      <span className={muted} data-testid="club-tile-payments-state" data-state="guardian_pays">
        {t('payments.club.tile.guardianPays')}
      </span>
    )
  }
  if (data.state === 'other_pays') {
    return (
      <span className="flex flex-col gap-1 text-sm" data-testid="club-tile-payments-state" data-state="other_pays">
        {data.otherPayers.map((other) => (
          <span key={`${other.wardFirstName}-${other.payerFirstName}`}>
            {t('payments.club.tile.otherPays', { child: other.wardFirstName, name: other.payerFirstName })}
          </span>
        ))}
      </span>
    )
  }
  return (
    <span className="flex flex-col gap-2" data-testid="club-tile-payments-state" data-state="due">
      <span className="flex flex-wrap items-center gap-2">
        <span className="text-lg font-semibold" data-testid="club-tile-payments-amount">
          {formatZloty(data.openTotal)}
        </span>
        <span className="text-muted-foreground text-sm" data-testid="club-tile-payments-due">
          {t('payments.club.tile.due', { date: formatDueDate(data.nearestDueDate, locale) })}
          {' · '}
          {/* "due 15 Dec · 2 charges" (mockup M-02, #1545): one fee or several waiting. */}
          <span data-testid="club-tile-payments-count">
            {t(`payments.club.tile.chargesCount.${pluralFormOf(data.openCount, locale)}`, { count: data.openCount })}
          </span>
        </span>
        {data.overdue ? <StatusTag status="error">{t('payments.club.charges.overdue')}</StatusTag> : null}
      </span>
      {/* The whole tile is the link; "Pay" reads as its call to action, not a second control. */}
      <span className="bg-primary text-primary-foreground inline-flex min-h-11 w-fit items-center rounded-md px-4 text-sm font-medium">
        {t('payments.club.tile.pay')}
      </span>
    </span>
  )
}
