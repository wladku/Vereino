'use client'
// The sign-up block of the public club event page (open tournaments spec P-OE1, REQ-OE02, BR-OE4, REQ-OE10; #1111) on
// the spot `vereino:public:event:actions` of `club_core`'s page; the context names the club and the event. Sessionless.
// It shows whether sign-up is open (with the deadline in the club's zone), closed or cancelled, and each category with
// its kind, birth years and fees, and "full" without any count (Q-OE05). It renders nothing while loading, on a 404
// (no sign-up, not public) or on an error: no disabled block. While sign-up is open, a "Sign up" button leads to the
// sign-up form (P-OE2, #1112); there is no disabled button otherwise. Phase 4 (#1114, REQ-OE14, REQ-OE15, BR-OE9,
// BR-OE10): a team category lists its accepted teams by team and club name, an individual category says how many
// signed up, and published final standings follow — never a person's or a child's name.
import type * as React from 'react'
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
      {category.teams && category.teams.length > 0 ? (
        <p className="w-full text-sm break-words" data-testid="open-event-board-teams">
          <span className="font-medium">{t('open_events.public.teams', { count: category.teams.length })}</span>{' '}
          {category.teams.map(teamLabel).join(', ')}
        </p>
      ) : null}
      {category.accepted ? (
        <p className="text-muted-foreground w-full text-sm" data-testid="open-event-board-accepted">
          {t('open_events.public.acceptedCount', { count: category.accepted })}
        </p>
      ) : null}
    </li>
  )
}

const teamLabel = (team: { teamName: string; clubName: string | null }): string =>
  team.clubName ? `${team.teamName} (${team.clubName})` : team.teamName

/** REQ-OE15: the published standings of each team category, in place order (ties share a place). */
function Standings({ categories }: { categories: readonly PublicBoardCategory[] }) {
  const t = useT()
  const placed = categories.filter((category) => category.standings && category.standings.length > 0)
  if (placed.length === 0) return null
  return (
    <div className="flex flex-col gap-3 border-t pt-3" data-testid="open-event-board-standings">
      <h3 className="font-semibold">{t('open_events.public.standings')}</h3>
      {placed.map((category) => (
        <div key={category.id} className="flex flex-col gap-1" data-category-id={category.id}>
          <p className="text-sm font-medium break-words">{category.name}</p>
          <ol className="flex flex-col text-sm" aria-label={category.name}>
            {(category.standings ?? []).map((line) => (
              <li key={`${String(line.place)}-${line.teamName}`} className="break-words">
                <span className="tabular-nums">{t('open_events.public.place', { place: line.place })}</span>{' '}
                {teamLabel(line)}
              </li>
            ))}
          </ol>
        </div>
      ))}
    </div>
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
      <Standings categories={board.categories} />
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
