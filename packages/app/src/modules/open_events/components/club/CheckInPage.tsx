'use client'
// `/club/open-events/[clubEventId]/check-in` — the check-in on the day, on the phone (open tournaments spec M-OE4,
// REQ-OE13, BR-OE5; #1114): per category the accepted entries in start-list order, each with a large "Arrived" toggle,
// the players a team brought, the fee state and a one-tap "Paid in cash" for a due fee, and a counter "8 / 12 arrived".
// Made for a weak connection: each toggle is its own request, retried, and the row shows "Not saved" with "Try again"
// until it succeeds. Check-in runs from the day before the event until the day after it ends; outside that the page
// says when and the toggles are off. States: loading skeleton, error with retry, not found, no access, no entries.
import * as React from 'react'
import Link from 'next/link'
import { useQueryClient } from '@tanstack/react-query'
import { ErrorMessage } from '@open-mercato/ui/backend/detail'
import { Alert, AlertDescription } from '@open-mercato/ui/primitives/alert'
import { Button } from '@open-mercato/ui/primitives/button'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { calendarDateInZone } from '@vereino/core'
import { MemberSkeleton, StatusTag, browserTimeZone, useClubTimeZone, useClubVocabularyT } from '@vereino/ui'
import { arrivedCount } from '../../lib/check-in'
import type { FeeState } from '../../lib/fees'
import { clubEntriesHref } from '../../lib/paths'
import { FIELD_CLASS, FeeStateTag } from './EntryParts'
import { OpenEventsClubFrame } from './OpenEventsClubFrame'
import {
  START_LIST_QUERY_KEY,
  saveCheckIn,
  useStartList,
  type StartListCategory,
  type StartListEntry,
} from './day-client'
import { recordFee } from './entries-client'
import { moneyLabel } from './open-events-client'

type RowState = {
  checkedInAt: string | null
  players: string
  updatedAt: string
  feeState: FeeState
  canRecordFee: boolean
  saving: boolean
  /** The last write was not saved (no answer after the retries, a conflict, check-in closed). */
  problem: 'unsaved' | 'conflict' | 'closed' | null
}

function rowStateOf(entry: StartListEntry): RowState {
  return {
    checkedInAt: entry.checkedInAt,
    players: String(entry.checkedInPlayers ?? entry.playersCount ?? ''),
    updatedAt: entry.updatedAt,
    feeState: entry.feeState,
    canRecordFee: entry.canRecordFee,
    saving: false,
    problem: null,
  }
}

const playersOf = (text: string): number | null => {
  const value = Number(text)
  return Number.isInteger(value) && value >= 1 && value <= 60 ? value : null
}

function titleOf(entry: StartListEntry): { title: string; subtitle: string | null } {
  if (entry.kind === 'team') return { title: entry.teamName ?? '—', subtitle: entry.clubName }
  return { title: entry.childName ?? '—', subtitle: entry.birthYear ? String(entry.birthYear) : null }
}

function CheckInRow({
  entry,
  currency,
  state,
  enabled,
  today,
  onChange,
}: {
  entry: StartListEntry
  currency: string
  state: RowState
  enabled: boolean
  today: string
  onChange: (update: (previous: RowState) => RowState) => void
}) {
  const t = useClubVocabularyT(useT(), apiCall)
  const locale = useLocale()
  const { title, subtitle } = titleOf(entry)
  const arrived = state.checkedInAt !== null
  const playersId = `open-checkin-players-${entry.id}`

  const send = async (nextArrived: boolean, playersText: string) => {
    onChange((previous) => ({
      ...previous,
      saving: true,
      problem: null,
      // Optimistic: the toggle shows the new state while the request runs; "Not saved" says when it did not land.
      checkedInAt: nextArrived ? (previous.checkedInAt ?? new Date().toISOString()) : null,
      players: playersText,
    }))
    const outcome = await saveCheckIn(entry.id, {
      arrived: nextArrived,
      ...(entry.kind === 'team' && nextArrived ? { players: playersOf(playersText) } : {}),
      updatedAt: state.updatedAt,
    })
    onChange((previous) => {
      if (outcome.status === 'ok') {
        return {
          ...previous,
          saving: false,
          problem: null,
          checkedInAt: outcome.checkedInAt,
          players: String(outcome.checkedInPlayers ?? playersText),
          updatedAt: outcome.updatedAt,
        }
      }
      const problem = outcome.status === 'closed' ? 'closed' : outcome.status === 'error' ? 'unsaved' : 'conflict'
      return { ...previous, saving: false, problem }
    })
  }

  const payCash = async () => {
    onChange((previous) => ({ ...previous, saving: true, problem: null }))
    const outcome = await recordFee(entry.id, 'cash', today, state.updatedAt)
    onChange((previous) =>
      outcome.status === 'ok'
        ? {
            ...previous,
            saving: false,
            feeState: 'paid',
            canRecordFee: false,
            updatedAt: outcome.updatedAt,
          }
        : { ...previous, saving: false, problem: outcome.status === 'error' ? 'unsaved' : 'conflict' },
    )
  }

  return (
    <li
      className="bg-card flex flex-col gap-3 rounded-lg border p-4"
      data-testid="open-checkin-row"
      data-entry-id={entry.id}
      data-arrived={arrived ? 'true' : 'false'}
      data-saving={state.saving ? 'true' : 'false'}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <span className="flex min-w-0 flex-col">
          <span className="font-semibold break-words">
            <span className="tabular-nums">{entry.number}.</span> {title}
          </span>
          {subtitle ? <span className="text-muted-foreground text-sm break-words">{subtitle}</span> : null}
        </span>
        <Button
          type="button"
          variant={arrived ? 'default' : 'outline'}
          className="min-h-12 min-w-32"
          aria-pressed={arrived}
          disabled={!enabled || state.saving}
          data-testid="open-checkin-toggle"
          onClick={() => {
            void send(!arrived, state.players)
          }}
        >
          {t(arrived ? 'open_events.checkIn.arrived' : 'open_events.checkIn.markArrived')}
        </Button>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        {entry.kind === 'team' ? (
          <div className="flex flex-col gap-1">
            <label htmlFor={playersId} className="text-sm font-medium">
              {t('open_events.checkIn.players')}
            </label>
            <input
              id={playersId}
              type="number"
              inputMode="numeric"
              min={1}
              max={60}
              className={`${FIELD_CLASS} w-24`}
              value={state.players}
              disabled={!enabled || state.saving}
              data-testid="open-checkin-players"
              onChange={(event) => {
                const players = event.target.value
                onChange((previous) => ({ ...previous, players }))
              }}
              onBlur={(event) => {
                if (arrived && playersOf(event.target.value) !== null) void send(true, event.target.value)
              }}
            />
          </div>
        ) : null}
        {entry.feeAmount ? (
          <span className="flex flex-wrap items-center gap-2 text-sm" data-testid="open-checkin-fee">
            <span className="tabular-nums">{moneyLabel(entry.feeAmount, currency, locale)}</span>
            <FeeStateTag state={state.feeState} />
          </span>
        ) : null}
        {state.canRecordFee ? (
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={state.saving}
            data-testid="open-checkin-fee-cash"
            onClick={() => {
              void payCash()
            }}
          >
            {t('open_events.checkIn.paidInCash')}
          </Button>
        ) : null}
      </div>
      {state.problem ? (
        <div className="flex flex-wrap items-center gap-2" role="status" data-testid="open-checkin-unsaved">
          <StatusTag status="error">{t(`open_events.checkIn.problem.${state.problem}`)}</StatusTag>
          {state.problem === 'unsaved' ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => {
                void send(arrived, state.players)
              }}
            >
              {t('open_events.checkIn.retry')}
            </Button>
          ) : null}
        </div>
      ) : null}
    </li>
  )
}

function CategoryBlock({
  category,
  rows,
  enabled,
  today,
  setRow,
}: {
  category: StartListCategory
  rows: Map<string, RowState>
  enabled: boolean
  today: string
  setRow: (id: string, update: (previous: RowState) => RowState) => void
}) {
  const t = useClubVocabularyT(useT(), apiCall)
  const states = category.entries.map((entry) => rows.get(entry.id) ?? rowStateOf(entry))
  const counter = arrivedCount(states)
  const headingId = `open-checkin-category-${category.id}`
  return (
    <section
      className="flex flex-col gap-3"
      aria-labelledby={headingId}
      data-testid="open-checkin-category"
      data-category-id={category.id}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id={headingId} className="text-lg font-semibold break-words">
          {category.name}
        </h2>
        <span className="text-sm font-medium tabular-nums" data-testid="open-checkin-counter" aria-live="polite">
          {t('open_events.checkIn.counter', { arrived: counter.arrived, total: counter.total })}
        </span>
      </div>
      {category.entries.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t('open_events.checkIn.emptyCategory')}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {category.entries.map((entry, index) => (
            <CheckInRow
              key={entry.id}
              entry={entry}
              currency={category.currency}
              state={states[index]}
              enabled={enabled}
              today={today}
              onChange={(update) => {
                setRow(entry.id, update)
              }}
            />
          ))}
        </ul>
      )}
    </section>
  )
}

function CheckIn({ clubEventId }: { clubEventId: string }) {
  const t = useClubVocabularyT(useT(), apiCall)
  const locale = useLocale()
  const queryClient = useQueryClient()
  const timeZone = useClubTimeZone() ?? browserTimeZone()
  const query = useStartList(clubEventId)
  const [rows, setRows] = React.useState<Map<string, RowState>>(new Map())
  const load = query.data
  const list = load?.status === 'ok' ? load.list : null

  const setRow = React.useCallback(
    (id: string, update: (previous: RowState) => RowState) => {
      setRows((current) => {
        const entry = list?.categories.flatMap((category) => category.entries).find((item) => item.id === id)
        const previous = current.get(id) ?? (entry ? rowStateOf(entry) : null)
        if (!previous) return current
        const next = new Map(current)
        next.set(id, update(previous))
        return next
      })
    },
    [list],
  )

  const back = (
    <Link
      href={clubEntriesHref(clubEventId, 'accepted')}
      className="inline-flex min-h-11 items-center text-sm underline underline-offset-4"
    >
      {t('open_events.checkIn.back')}
    </Link>
  )

  if (load === null) {
    return (
      <section className="flex flex-col gap-3" data-testid="open-checkin-forbidden">
        {back}
        <p className="text-muted-foreground">{t('open_events.entries.noAccess')}</p>
      </section>
    )
  }
  if (load?.status === 'not_found') {
    return (
      <section className="flex flex-col gap-3" data-testid="open-checkin-not-found">
        {back}
        <h1 className="text-xl font-semibold">{t('open_events.entries.list.notFoundTitle')}</h1>
        <p className="text-muted-foreground">{t('open_events.errors.open_event_not_found')}</p>
      </section>
    )
  }

  let body: React.ReactNode
  if (!list && query.isFetching) {
    body = <MemberSkeleton shape="rows" label={t('open_events.club.loading')} />
  } else if (!list) {
    body = (
      <ErrorMessage
        label={t('open_events.checkIn.errors.load')}
        action={
          <Button type="button" variant="outline" className="min-h-11" onClick={() => void query.refetch()}>
            {t('open_events.club.actions.retry')}
          </Button>
        }
      />
    )
  } else {
    const today = calendarDateInZone(new Date(), list.timeZone || timeZone)
    const dayLabel = (date: string | null) =>
      date ? new Date(`${date}T12:00:00Z`).toLocaleDateString(locale, { dateStyle: 'medium', timeZone: 'UTC' }) : ''
    body = (
      <>
        {!list.checkIn.open ? (
          <Alert style="light" status="information" data-testid="open-checkin-closed">
            <AlertDescription>
              {list.checkIn.from
                ? t('open_events.checkIn.closedWindow', {
                    from: dayLabel(list.checkIn.from),
                    to: dayLabel(list.checkIn.to),
                  })
                : t('open_events.checkIn.closedNoDate')}
            </AlertDescription>
          </Alert>
        ) : null}
        {list.categories.every((category) => category.entries.length === 0) ? (
          <p className="text-muted-foreground" data-testid="open-checkin-empty">
            {t('open_events.checkIn.empty')}
          </p>
        ) : (
          list.categories.map((category) => (
            <CategoryBlock
              key={category.id}
              category={category}
              rows={rows}
              enabled={list.checkIn.open}
              today={today}
              setRow={setRow}
            />
          ))
        )}
      </>
    )
  }

  return (
    <section
      className="flex flex-col gap-4"
      aria-labelledby="open-checkin-heading"
      aria-busy={query.isFetching}
      data-testid="open-checkin-page"
    >
      {back}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 id="open-checkin-heading" className="text-xl font-semibold">
            {t('open_events.checkIn.title')}
          </h1>
          {list ? <p className="text-muted-foreground break-words">{list.eventName}</p> : null}
        </div>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          onClick={() => {
            setRows(new Map())
            void queryClient.invalidateQueries({ queryKey: [START_LIST_QUERY_KEY, clubEventId] })
          }}
        >
          {t('open_events.checkIn.refresh')}
        </Button>
      </div>
      {body}
    </section>
  )
}

export function CheckInPage({ clubEventId }: { clubEventId: string }) {
  return <OpenEventsClubFrame>{() => <CheckIn clubEventId={clubEventId} />}</OpenEventsClubFrame>
}
