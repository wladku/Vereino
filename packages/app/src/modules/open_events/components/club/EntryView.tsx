'use client'
// One entry (open tournaments spec M-OE3, B-OE1, REQ-OE07, REQ-OE08, BR-OE1, BR-OE2, BR-OE8; #1112), the same content
// on the member page `/club/open-events/entries/[id]` and in the back office `/backend/open_events/entries/[id]`: the
// team (name, club, players count) or the child (name, birth year, club), the contact with tap-to-mail and tap-to-call,
// the claimed fee tier and partner club, the waiting number, the note behind "Show", the reject reason and the history.
// A sticky bar offers **Accept** (sheet; "accept beyond places" when the category is full), **Waiting list** (a new
// entry), **Reject** (reason required) while the entry is open, and **Withdraw for the entrant** (confirmation) while
// it may be withdrawn. States: loading, not found (404, also an event the caller does not organise), no access, error
// with retry, and "changed by someone else — reload" after a 409.
// Phase 3 (#1113, DD-OE09, BR-OE8): the fee — the confirmed tier, the amount, to pay / paid / cancelled and the day it
// was recorded — with **Paid in cash** and **Paid by transfer** while it is due, **Cancel fee** for an entry withdrawn
// after the deadline, and a warning on a paid fee of a closed entry (a refund is the treasurer's, by the club's rule).
import * as React from 'react'
import Link from 'next/link'
import { useQueryClient } from '@tanstack/react-query'
import { ErrorMessage } from '@open-mercato/ui/backend/detail'
import { Alert, AlertDescription, AlertTitle } from '@open-mercato/ui/primitives/alert'
import { Button } from '@open-mercato/ui/primitives/button'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { MemberSkeleton, browserTimeZone, useClubTimeZone, useClubVocabularyT } from '@vereino/ui'
import {
  AcceptSheet,
  CancelFeeSheet,
  FeeSheet,
  RejectSheet,
  WithdrawSheet,
  type SheetSide,
} from './EntryDecisionSheets'
import { EntryStateTag, FeeStateTag, tierLabel } from './EntryParts'
import { moneyLabel } from './open-events-client'
import {
  ENTRIES_QUERY_KEY,
  ENTRIES_SUMMARY_QUERY_KEY,
  ENTRY_QUERY_KEY,
  instantDateLabel,
  useEntry,
  waitEntry,
  type DecisionOutcome,
  type EntryDetail,
} from './entries-client'

export type EntryViewProps = {
  id: string
  /** The list the page belongs to ("Back to entries"); the member list is the entry's event. */
  listHref: (entry: EntryDetail | null) => string
  /** `member`: a bottom sheet and a bar above the bottom navigation; `backend`: a side sheet and a bar at the bottom. */
  shell: 'member' | 'backend'
}

type Notice =
  | { kind: 'accepted' }
  | { kind: 'waiting'; number: number | null }
  | { kind: 'rejected' }
  | { kind: 'withdrawn' }
  | { kind: 'feePaid' }
  | { kind: 'feeCancelled' }
  | { kind: 'conflict' }
  | { kind: 'error' }
  | null

const LINK_CLASS = 'inline-flex min-h-11 items-center break-all underline underline-offset-4'

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-muted-foreground text-xs font-medium">{label}</dt>
      <dd className="break-words">{children}</dd>
    </div>
  )
}

/** The heading of an entry: the team's name or the child's name. */
function entryTitle(entry: EntryDetail): string {
  if (entry.kind === 'team') return entry.teamName ?? '—'
  return [entry.childFirstName, entry.childLastName].filter(Boolean).join(' ') || '—'
}

function Details({ entry }: { entry: EntryDetail }) {
  const t = useClubVocabularyT(useT(), apiCall)
  const locale = useLocale()
  const timeZone = useClubTimeZone() ?? browserTimeZone()
  const [showNote, setShowNote] = React.useState(false)
  const base = React.useId()
  const empty = t('open_events.entries.empty')
  const contact = [entry.contactFirstName, entry.contactLastName].filter(Boolean).join(' ')
  const history: [string, string | null][] = [
    ['created', entry.createdAt],
    ['confirmed', entry.confirmedAt],
    ['decided', entry.decidedAt],
    ['closed', entry.closedAt],
  ]
  const dateTime = (value: string) => {
    const at = new Date(value)
    if (Number.isNaN(at.getTime())) return ''
    try {
      return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(at)
    } catch {
      return instantDateLabel(value, locale, timeZone)
    }
  }
  return (
    <>
      <section aria-labelledby={`${base}-entrant`} className="flex flex-col gap-3">
        <h2 id={`${base}-entrant`} className="text-lg font-semibold">
          {t(entry.kind === 'team' ? 'open_events.entries.detail.team' : 'open_events.entries.detail.child')}
        </h2>
        <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
          {entry.kind === 'team' ? (
            <>
              <Fact label={t('open_events.entries.fields.teamName')}>{entry.teamName ?? empty}</Fact>
              <Fact label={t('open_events.entries.fields.clubName')}>{entry.clubName ?? empty}</Fact>
              <Fact label={t('open_events.entries.fields.playersCount')}>
                <span className="tabular-nums">{entry.playersCount ?? empty}</span>
              </Fact>
            </>
          ) : (
            <>
              <Fact label={t('open_events.entries.fields.childName')}>
                {[entry.childFirstName, entry.childLastName].filter(Boolean).join(' ') || empty}
              </Fact>
              <Fact label={t('open_events.entries.fields.birthYear')}>
                <span className="tabular-nums">{entry.birthYear ?? empty}</span>
              </Fact>
              <Fact label={t('open_events.entries.fields.childClubName')}>{entry.childClubName ?? empty}</Fact>
            </>
          )}
          <Fact label={t('open_events.entries.fields.category')}>{entry.category.name}</Fact>
          <Fact label={t('open_events.entries.fields.tier')}>
            {entry.partnerClubName
              ? `${tierLabel(t, entry.feeTierClaim)} · ${entry.partnerClubName}`
              : tierLabel(t, entry.feeTierClaim)}
          </Fact>
          {entry.waitingNumber !== null ? (
            <Fact label={t('open_events.entries.detail.waitingNumber')}>
              <span className="tabular-nums" data-testid="open-entry-waiting-number">
                {t('open_events.entries.list.waitingNumber', { number: entry.waitingNumber })}
              </span>
            </Fact>
          ) : null}
          <Fact label={t('open_events.entries.detail.source')}>{t(`open_events.entries.source.${entry.source}`)}</Fact>
        </dl>
      </section>

      <section aria-labelledby={`${base}-contact`} className="flex flex-col gap-3">
        <h2 id={`${base}-contact`} className="text-lg font-semibold">
          {t(
            entry.kind === 'individual' ? 'open_events.entries.detail.guardian' : 'open_events.entries.detail.contact',
          )}
        </h2>
        <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
          <Fact label={t('open_events.entries.fields.contactName')}>{contact || empty}</Fact>
          <Fact label={t('open_events.entries.fields.email')}>
            <a href={`mailto:${entry.contactEmail}`} className={LINK_CLASS} data-testid="open-entry-email">
              {entry.contactEmail}
            </a>
          </Fact>
          <Fact label={t('open_events.entries.fields.phone')}>
            <a href={`tel:${entry.contactPhone}`} className={LINK_CLASS} data-testid="open-entry-phone">
              {entry.contactPhone}
            </a>
          </Fact>
        </dl>
        <div className="flex flex-col gap-2">
          <h3 className="text-sm font-medium">{t('open_events.entries.fields.note')}</h3>
          {entry.note ? (
            <>
              <div>
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  aria-expanded={showNote}
                  aria-controls={`${base}-note`}
                  data-testid="open-entry-note-toggle"
                  onClick={() => {
                    setShowNote((current) => !current)
                  }}
                >
                  {t(showNote ? 'open_events.entries.detail.hideNote' : 'open_events.entries.detail.showNote')}
                </Button>
              </div>
              {showNote ? (
                <p id={`${base}-note`} className="bg-muted/50 rounded-md border p-3 text-sm whitespace-pre-wrap">
                  {entry.note}
                </p>
              ) : null}
            </>
          ) : (
            <p className="text-muted-foreground text-sm">{t('open_events.entries.detail.noNote')}</p>
          )}
        </div>
      </section>

      {entry.fee.state !== 'none' || entry.fee.amount !== null ? (
        <section aria-labelledby={`${base}-fee`} className="flex flex-col gap-3" data-testid="open-entry-fee">
          <h2 id={`${base}-fee`} className="text-lg font-semibold">
            {t('open_events.entries.fee.title')}
          </h2>
          <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
            <Fact label={t('open_events.entries.fee.tier')}>
              {entry.fee.tier ? tierLabel(t, entry.fee.tier) : empty}
            </Fact>
            <Fact label={t('open_events.entries.fee.amountLabel')}>
              <span className="tabular-nums" data-testid="open-entry-fee-amount">
                {entry.fee.amount
                  ? moneyLabel(entry.fee.amount, entry.fee.currency, locale)
                  : t('open_events.entries.fee.free')}
              </span>
            </Fact>
            <Fact label={t('open_events.entries.fee.state')}>
              {entry.fee.state === 'none' ? empty : <FeeStateTag state={entry.fee.state} />}
            </Fact>
            {entry.fee.paidAt ? (
              <Fact label={t('open_events.entries.fee.recordedAt')}>
                <span className="tabular-nums">{dateTime(entry.fee.paidAt)}</span>
              </Fact>
            ) : null}
          </dl>
          {entry.fee.paidAfterClose ? (
            <Alert style="lighter" status="information" data-testid="open-entry-fee-paid-after-close">
              <AlertDescription>{t('open_events.entries.fee.paidAfterClose')}</AlertDescription>
            </Alert>
          ) : null}
        </section>
      ) : null}

      {entry.state === 'rejected' && entry.decisionReason ? (
        <section aria-labelledby={`${base}-reason`} className="flex flex-col gap-2">
          <h2 id={`${base}-reason`} className="text-lg font-semibold">
            {t('open_events.entries.detail.reason')}
          </h2>
          <p className="text-sm whitespace-pre-wrap" data-testid="open-entry-decision-reason">
            {entry.decisionReason}
          </p>
        </section>
      ) : null}

      <section aria-labelledby={`${base}-history`} className="flex flex-col gap-2">
        <h2 id={`${base}-history`} className="text-lg font-semibold">
          {t('open_events.entries.detail.history')}
        </h2>
        <ol className="flex flex-col gap-1 text-sm" data-testid="open-entry-history">
          {history
            .filter((step): step is [string, string] => Boolean(step[1]))
            .map(([step, at]) => (
              <li key={step} className="flex flex-wrap gap-x-2">
                <span className="font-medium">
                  {step === 'closed'
                    ? t('open_events.entries.history.closedAs', {
                        state: t(`open_events.entries.states.${entry.state}`),
                      })
                    : t(`open_events.entries.history.${step}`)}
                </span>
                <span className="text-muted-foreground tabular-nums">{dateTime(at)}</span>
              </li>
            ))}
        </ol>
      </section>
    </>
  )
}

export function EntryView({ id, listHref, shell }: EntryViewProps) {
  const t = useClubVocabularyT(useT(), apiCall)
  const queryClient = useQueryClient()
  const query = useEntry(id)
  const [sheet, setSheet] = React.useState<'accept' | 'reject' | 'withdraw' | 'cash' | 'transfer' | 'cancelFee' | null>(
    null,
  )
  const [waiting, setWaiting] = React.useState(false)
  const [notice, setNotice] = React.useState<Notice>(null)
  const side: SheetSide = shell === 'member' ? 'bottom' : 'right'

  const refresh = React.useCallback(
    () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: [ENTRY_QUERY_KEY, id] }),
        queryClient.invalidateQueries({ queryKey: [ENTRIES_QUERY_KEY] }),
        queryClient.invalidateQueries({ queryKey: [ENTRIES_SUMMARY_QUERY_KEY] }),
      ]),
    [queryClient, id],
  )

  const reload = React.useCallback(async () => {
    setNotice(null)
    await refresh()
  }, [refresh])

  const load = query.data
  const entry = load?.status === 'ok' ? load.entry : null
  const back = (
    <div>
      <Link href={listHref(entry)} className="inline-flex min-h-11 items-center text-sm underline underline-offset-4">
        {t('open_events.entries.detail.back')}
      </Link>
    </div>
  )

  if (load === undefined && query.isFetching) {
    return <MemberSkeleton shape="fields" label={t('open_events.club.loading')} />
  }
  if (load === null) {
    return (
      <section className="flex flex-col gap-3" data-testid="open-entry-forbidden">
        {back}
        <p className="text-muted-foreground">{t('open_events.entries.noAccess')}</p>
      </section>
    )
  }
  if (load === undefined) {
    return (
      <div className="flex flex-col gap-3">
        {back}
        <ErrorMessage
          label={t('open_events.entries.errors.detail')}
          action={
            <Button type="button" variant="outline" className="min-h-11" onClick={() => void query.refetch()}>
              {t('open_events.club.actions.retry')}
            </Button>
          }
        />
      </div>
    )
  }
  if (!entry) {
    return (
      <section className="flex flex-col gap-3" data-testid="open-entry-not-found">
        {back}
        <h1 className="text-xl font-semibold">{t('open_events.entries.detail.notFoundTitle')}</h1>
        <p className="text-muted-foreground">{t('open_events.entries.errors.entry_not_found')}</p>
      </section>
    )
  }

  const handle = (outcome: DecisionOutcome, done: Exclude<Notice, null>) => {
    setSheet(null)
    if (outcome.status === 'conflict') {
      setNotice({ kind: 'conflict' })
      return
    }
    if (outcome.status === 'not_found') {
      void reload()
      return
    }
    if (outcome.status !== 'ok') {
      setNotice({ kind: 'error' })
      return
    }
    setNotice(done.kind === 'waiting' ? { kind: 'waiting', number: outcome.waitingNumber } : done)
    void refresh()
  }

  const onWait = async () => {
    if (waiting) return
    setWaiting(true)
    setNotice(null)
    const outcome = await waitEntry(entry.id, entry.updatedAt)
    setWaiting(false)
    handle(outcome, { kind: 'waiting', number: null })
  }

  const canDecide = entry.canDecide
  const canWait = canDecide && entry.state === 'new'
  const barClass =
    shell === 'member'
      ? 'bg-background sticky bottom-(--member-nav-height) z-30 -mx-4 flex flex-wrap gap-2 border-t px-4 py-3 sm:static sm:mx-0 sm:border-0 sm:p-0'
      : 'bg-background sticky bottom-0 z-30 flex flex-wrap gap-2 border-t py-3'

  return (
    <article
      className="flex flex-col gap-6"
      aria-labelledby="open-entry-heading"
      data-testid="open-entry-detail"
      data-entry-id={entry.id}
      data-state={entry.state}
    >
      {back}
      <header className="flex flex-col gap-2">
        <h1 id="open-entry-heading" className="text-xl font-semibold break-words">
          {entryTitle(entry)}
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          <EntryStateTag state={entry.state} />
          <span className="text-muted-foreground text-sm break-words">
            {[entry.eventName, entry.category.name].join(' · ')}
          </span>
        </div>
      </header>

      {notice?.kind === 'conflict' ? (
        <Alert style="light" status="warning" data-testid="open-entry-conflict">
          <AlertTitle>{t('open_events.entries.conflict.title')}</AlertTitle>
          <AlertDescription>
            <div className="flex flex-col items-start gap-2">
              <span>{t('open_events.entries.conflict.text')}</span>
              <Button type="button" variant="outline" className="min-h-11" onClick={() => void reload()}>
                {t('open_events.entries.conflict.reload')}
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      ) : null}
      {notice?.kind === 'error' ? (
        <Alert style="light" status="error" data-testid="open-entry-error">
          <AlertDescription>{t('open_events.entries.errors.decision')}</AlertDescription>
        </Alert>
      ) : null}
      {notice && notice.kind !== 'conflict' && notice.kind !== 'error' ? (
        <Alert style="light" status="success" data-testid="open-entry-decision-done">
          <AlertDescription>
            {notice.kind === 'waiting'
              ? notice.number === null
                ? t('open_events.entries.done.waiting')
                : t('open_events.entries.done.waitingNumber', { number: notice.number })
              : t(`open_events.entries.done.${notice.kind}`)}
          </AlertDescription>
        </Alert>
      ) : null}

      <Details entry={entry} />

      {canDecide || entry.canWithdraw || entry.fee.canRecord || entry.fee.canCancel ? (
        <div className={barClass} role="group" aria-label={t('open_events.entries.detail.actions')}>
          {canDecide ? (
            <Button
              type="button"
              className="min-h-11 flex-1 sm:flex-none"
              data-testid="open-entry-accept"
              onClick={() => {
                setNotice(null)
                setSheet('accept')
              }}
            >
              {t('open_events.entries.actions.accept')}
            </Button>
          ) : null}
          {canWait ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11 flex-1 sm:flex-none"
              disabled={waiting}
              data-testid="open-entry-wait"
              onClick={() => void onWait()}
            >
              {waiting ? t('open_events.entries.actions.saving') : t('open_events.entries.actions.waiting')}
            </Button>
          ) : null}
          {canDecide ? (
            <Button
              type="button"
              variant="destructive"
              className="min-h-11 flex-1 sm:flex-none"
              data-testid="open-entry-reject"
              onClick={() => {
                setNotice(null)
                setSheet('reject')
              }}
            >
              {t('open_events.entries.actions.reject')}
            </Button>
          ) : null}
          {entry.fee.canRecord ? (
            <>
              <Button
                type="button"
                className="min-h-11 flex-1 sm:flex-none"
                data-testid="open-entry-fee-cash"
                onClick={() => {
                  setNotice(null)
                  setSheet('cash')
                }}
              >
                {t('open_events.entries.fee.cash.action')}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="min-h-11 flex-1 sm:flex-none"
                data-testid="open-entry-fee-transfer"
                onClick={() => {
                  setNotice(null)
                  setSheet('transfer')
                }}
              >
                {t('open_events.entries.fee.transfer.action')}
              </Button>
            </>
          ) : null}
          {entry.fee.canCancel ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11 flex-1 sm:flex-none"
              data-testid="open-entry-fee-cancel"
              onClick={() => {
                setNotice(null)
                setSheet('cancelFee')
              }}
            >
              {t('open_events.entries.fee.cancel.action')}
            </Button>
          ) : null}
          {entry.canWithdraw ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11 flex-1 sm:flex-none"
              data-testid="open-entry-withdraw"
              onClick={() => {
                setNotice(null)
                setSheet('withdraw')
              }}
            >
              {t('open_events.entries.actions.withdraw')}
            </Button>
          ) : null}
        </div>
      ) : null}

      {sheet === 'accept' ? (
        <AcceptSheet
          key={`accept-${entry.updatedAt}`}
          entry={entry}
          open
          side={side}
          onOpenChange={(open) => {
            if (!open) setSheet(null)
          }}
          onOutcome={(outcome) => {
            handle(outcome, { kind: 'accepted' })
          }}
        />
      ) : null}
      {sheet === 'reject' ? (
        <RejectSheet
          key={`reject-${entry.updatedAt}`}
          entry={entry}
          open
          side={side}
          onOpenChange={(open) => {
            if (!open) setSheet(null)
          }}
          onOutcome={(outcome) => {
            handle(outcome, { kind: 'rejected' })
          }}
        />
      ) : null}
      {sheet === 'withdraw' ? (
        <WithdrawSheet
          key={`withdraw-${entry.updatedAt}`}
          entry={entry}
          open
          side={side}
          onOpenChange={(open) => {
            if (!open) setSheet(null)
          }}
          onOutcome={(outcome) => {
            handle(outcome, { kind: 'withdrawn' })
          }}
        />
      ) : null}
      {sheet === 'cash' || sheet === 'transfer' ? (
        <FeeSheet
          key={`fee-${sheet}-${entry.updatedAt}`}
          entry={entry}
          method={sheet}
          open
          side={side}
          onOpenChange={(open) => {
            if (!open) setSheet(null)
          }}
          onOutcome={(outcome) => {
            handle(outcome, { kind: 'feePaid' })
          }}
        />
      ) : null}
      {sheet === 'cancelFee' ? (
        <CancelFeeSheet
          key={`fee-cancel-${entry.updatedAt}`}
          entry={entry}
          open
          side={side}
          onOpenChange={(open) => {
            if (!open) setSheet(null)
          }}
          onOutcome={(outcome) => {
            handle(outcome, { kind: 'feeCancelled' })
          }}
        />
      ) : null}
    </article>
  )
}
