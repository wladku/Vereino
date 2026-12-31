'use client'
// `/club/orders` — M-16 (payments spec REQ-032, REQ-002; issue #116): the kit order campaigns that cover the payer's
// children, each child with its state — not ordered, to pay, paid, picked up — and the way into the order form. States:
// loading, error with retry, empty ("no campaign for your children"), and the payer gate of the frame (a minor sees
// no orders and no prices). Since #299 (payments parity spec REQ-C11): each campaign shows its stage badge, "orders
// until {date}", "ready for pickup from the coach" or "closed on {date}", and the payment deadline; each child its
// payment badge and, apart from it, "picked up". In the new look (`guardian-kit-order`, #2163) each child row carries
// the child's marker and the rows of a campaign are separated by lines (`refresh:` classes only).
import * as React from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { ErrorMessage } from '@open-mercato/ui/backend/detail'
import { Button } from '@open-mercato/ui/primitives/button'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { personMarkerIndex } from '@vereino/core'
import { MemberSkeleton, Notice, PersonMarker, StatusTag, useClubVocabularyT } from '@vereino/ui'
import { campaignDeadlineLine, childPaymentState, type ChildOrderState } from '../../../lib/orders'
import { formatMoney } from '../../client-helpers'
import { STAGE_VARIANTS } from '../../orders/orders-client'
import { PaymentsClubFrame } from '../PaymentsClubFrame'
import { MY_ORDERS_QUERY_KEY, clubOrderHref, type MyCampaign } from './order-client'

const STATE_VARIANT: Record<ChildOrderState, 'neutral' | 'warning' | 'success' | 'info'> = {
  not_ordered: 'neutral',
  to_pay: 'warning',
  paid: 'success',
  picked_up: 'info',
}

function DeadlineLine({ campaign }: { campaign: MyCampaign }) {
  const t = useClubVocabularyT(useT(), apiCall)
  const locale = useLocale()
  const line = campaignDeadlineLine(campaign)
  const date = formatDate(campaign.closesOn, locale)
  if (line === 'orders_until') return <>{t('payments.orders.club.deadline', { date })}</>
  if (line === 'ready_for_pickup') return <>{t('payments.orders.club.readyForPickup')}</>
  return <>{t('payments.orders.club.closedOn', { date })}</>
}

class LoadError extends Error {}

function formatDate(value: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(
    new Date(`${value}T00:00:00Z`),
  )
}

function Campaigns({ wardIds }: { wardIds: readonly string[] }) {
  const t = useClubVocabularyT(useT(), apiCall)
  const locale = useLocale()
  const query = useQuery({
    queryKey: MY_ORDERS_QUERY_KEY,
    queryFn: async () => {
      const call = await apiCall<{ items: MyCampaign[] }>('/api/payments/my-orders')
      if (!call.ok || !call.result) throw new LoadError(String(call.status))
      return call.result.items
    },
  })
  if (query.isLoading) return <MemberSkeleton shape="tiles" label={t('payments.orders.club.loading')} />
  if (query.isError || !query.data) {
    return (
      <ErrorMessage
        label={t('payments.orders.club.errors.load')}
        action={
          <Button type="button" variant="outline" className="min-h-11" onClick={() => void query.refetch()}>
            {t('payments.club.retry')}
          </Button>
        }
      />
    )
  }
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">{t('payments.orders.club.listTitle')}</h1>
      {query.data.length === 0 ? (
        <Notice data-testid="club-orders-empty">
          <p className="max-w-prose">{t('payments.orders.club.empty')}</p>
        </Notice>
      ) : null}
      <ul className="flex flex-col gap-4" data-testid="club-orders">
        {query.data.map((campaign) => (
          <li
            key={campaign.id}
            className="bg-card flex flex-col gap-3 rounded-lg border p-4"
            data-testid="club-order-campaign"
          >
            <div className="flex flex-col gap-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-semibold">{campaign.name}</h2>
                <span data-testid="club-order-stage" data-stage={campaign.status}>
                  <StatusTag status={STAGE_VARIANTS[campaign.status]}>
                    {t(`payments.orders.stage.${campaign.status}`)}
                  </StatusTag>
                </span>
              </div>
              <p className="text-sm" data-testid="club-order-deadline">
                <DeadlineLine campaign={campaign} />
              </p>
              <p className="text-muted-foreground text-sm" data-testid="club-order-payment-due">
                {t('payments.orders.club.paymentDue', { date: formatDate(campaign.paymentDueOn, locale) })}
              </p>
            </div>
            <ul className="flex flex-col gap-2">
              {campaign.children.map((child) => {
                const payment = childPaymentState(child)
                return (
                  <li
                    key={child.personId}
                    className="refresh:border-t refresh:pt-3 refresh:first:border-t-0 refresh:first:pt-0 flex flex-wrap items-center justify-between gap-2"
                    data-testid="club-order-child"
                    data-child={child.firstName}
                  >
                    <span className="refresh:flex-row refresh:items-center refresh:gap-3 flex flex-col">
                      <span className="refresh:inline-flex hidden">
                        <PersonMarker
                          name={child.firstName}
                          index={personMarkerIndex(wardIds, child.personId)}
                          showName={false}
                        />
                      </span>
                      <span className="flex flex-col">
                        <span className="font-medium">{child.firstName}</span>
                        {child.groupName ? (
                          <span className="text-muted-foreground text-sm">{child.groupName}</span>
                        ) : null}
                      </span>
                    </span>
                    <span className="flex flex-wrap items-center gap-2">
                      <span data-testid="club-order-child-payment" data-state={payment}>
                        <StatusTag status={STATE_VARIANT[payment]}>
                          {t(`payments.orders.club.state.${payment}`)}
                        </StatusTag>
                      </span>
                      {payment === 'to_pay' ? (
                        <span className="text-sm">{formatMoney(child.remaining, locale)}</span>
                      ) : null}
                      {child.state === 'picked_up' ? (
                        <span data-testid="club-order-child-picked-up">
                          <StatusTag status={STATE_VARIANT.picked_up}>
                            {t('payments.orders.club.state.picked_up')}
                          </StatusTag>
                        </span>
                      ) : null}
                      <Button asChild variant={child.orderId ? 'outline' : 'default'} className="min-h-11">
                        <Link href={clubOrderHref(campaign.id, child.personId)}>
                          {child.orderId || !campaign.ordersOpen
                            ? t('payments.orders.club.view')
                            : t('payments.orders.club.order')}
                        </Link>
                      </Button>
                    </span>
                  </li>
                )
              })}
            </ul>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function ClubOrdersPage() {
  return (
    <PaymentsClubFrame skeleton="tiles" loadErrorKey="payments.orders.club.errors.load">
      {(profile) => <Campaigns wardIds={profile.wards.map((ward) => ward.personId)} />}
    </PaymentsClubFrame>
  )
}
