'use client'
// The sign-up block of the public club event page (open tournaments spec P-OE1, REQ-OE02, BR-OE4, REQ-OE10; #1111) on
// the spot `vereino:public:event:actions` of `club_core`'s page; the context names the club and the event. Sessionless.
// It shows whether sign-up is open (with the deadline in the club's zone), closed or cancelled, and each category with
// its kind, birth years and fees, and "full" without any count (Q-OE05). It renders nothing while loading, on a 404
// (no sign-up, not public) or on an error: no disabled block. While sign-up is open, a "Sign up" button leads to the
// sign-up form (P-OE2, #1112); there is no disabled button otherwise.
import * as React from 'react'
import Link from 'next/link'
import { Button } from '@open-mercato/ui/primitives/button'
import type { InjectionWidgetComponentProps } from '@open-mercato/shared/modules/widgets/injection'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { StatusTag } from '@vereino/ui'
import { signupPath } from '../../../lib/paths'
import {
  birthYearsLabel,
  instantDateTimeLabel,
  moneyLabel,
  usePublicBoard,
  type PublicBoardCategory,
} from '../../../components/club/open-events-client'

export type EventSignupContext = {
  clubSlug?: unknown
  eventSlug?: unknown
  placement?: unknown
}

const text = (value: unknown): string => (typeof value === 'string' ? value : '')

function CategoryLine({ category }: { category: PublicBoardCategory }) {
  const t = useT()
  const locale = useLocale()
  const money = (minor: number) => moneyLabel(minor, category.currency, locale)
  const extras = [
    category.feeMember !== null ? t('open_events.public.memberFee', { fee: money(category.feeMember) }) : null,
    category.feePartner !== null ? t('open_events.public.partnerFee', { fee: money(category.feePartner) }) : null,
  ].filter((entry): entry is string => entry !== null)
  const fee = extras.length > 0 ? `${money(category.feeStandard)} (${extras.join(', ')})` : money(category.feeStandard)
  return (
    <li
      className="flex flex-wrap items-center justify-between gap-2 border-t py-2 first:border-t-0"
      data-testid="open-event-board-category"
      data-full={category.full ? 'true' : 'false'}
    >
      <span className="flex min-w-0 flex-col">
        <span className="font-medium break-words">{category.name}</span>
        <span className="text-muted-foreground text-sm">
          {[
            t(`open_events.public.kind.${category.kind}`),
            t('open_events.public.birthYears', {
              years: birthYearsLabel(category.birthYearFrom, category.birthYearTo),
            }),
            fee,
          ].join(' · ')}
        </span>
      </span>
      {category.full ? <StatusTag status="warning">{t('open_events.public.full')}</StatusTag> : null}
    </li>
  )
}

export default function EventSignupWidget({
  context,
}: InjectionWidgetComponentProps<EventSignupContext, Record<string, unknown>>) {
  const t = useT()
  const locale = useLocale()
  const clubSlug = text(context.clubSlug)
  const eventSlug = text(context.eventSlug)
  const query = usePublicBoard(clubSlug, eventSlug)
  const board = query.data
  if (!clubSlug || !eventSlug || !board) return null

  let stateLine: React.ReactNode
  if (board.signupState === 'open') {
    stateLine = (
      <p className="text-sm font-medium" data-testid="open-event-board-deadline">
        {t('open_events.public.until', {
          date: instantDateTimeLabel(board.signupClosesAt, locale, board.timeZone),
        })}
      </p>
    )
  } else if (board.signupState === 'cancelled') {
    stateLine = <StatusTag status="canceled">{t('open_events.public.cancelled')}</StatusTag>
  } else {
    stateLine = <StatusTag status="closed">{t('open_events.public.closed')}</StatusTag>
  }

  return (
    <section
      className="bg-card flex flex-col gap-3 rounded-lg border p-4"
      aria-labelledby="open-event-board-heading"
      data-testid="open-event-board"
      data-state={board.signupState}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="open-event-board-heading" className="text-lg font-semibold">
          {t('open_events.public.title')}
        </h2>
        {stateLine}
      </div>
      {board.categories.length > 0 ? (
        <ul className="flex flex-col" aria-label={t('open_events.public.categories')}>
          {board.categories.map((category) => (
            <CategoryLine key={category.id} category={category} />
          ))}
        </ul>
      ) : null}
      {board.signupState === 'open' ? (
        <Button asChild className="h-auto min-h-11 max-w-full self-start whitespace-normal">
          <Link href={signupPath(clubSlug, eventSlug)} data-testid="open-event-signup-button">
            {t('open_events.public.signUp')}
          </Link>
        </Button>
      ) : null}
    </section>
  )
}
