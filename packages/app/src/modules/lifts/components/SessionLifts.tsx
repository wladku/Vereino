'use client'
// The "Lifts" section of `/club/occurrences/[id]` (parent lifts spec M-P1, M-P2, M-P3; REQ-LF06, REQ-LF08, REQ-LF11,
// REQ-LF12; #922): free seats per direction, the caller's agreed lifts with the other side's phone and **Call**, the
// decisions waiting for them, the open offers and requests of the circle, the offer / request / proposal sheets, and
// "Copy a summary for the group chat" (no children's names, no phones). States: loading, hidden (lifts off, not
// eligible), consent missing (a link to the profile), the notice before the first write, empty, closed, cancelled,
// error with retry. A teenager sees their own lift without a phone and no actions. Phone first (375 px).
import * as React from 'react'
import Link from 'next/link'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { Button } from '@open-mercato/ui/primitives/button'
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@open-mercato/ui/primitives/dialog'
import { Label } from '@open-mercato/ui/primitives/label'
import { Sheet, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@open-mercato/ui/primitives/sheet'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import {
  FieldErrorMessage,
  fieldProblemProps,
  focusFirstProblem,
  MemberSkeleton,
  Notice,
  problemOf,
  StatusTag,
  type FieldProblem,
} from '@vereino/ui'
import { DialogContent, SheetContent } from '@/components/ui/dialog'
import { chatSummary } from '../lib/summary'
import {
  NOTE_MAX,
  PICKUP_PLACE_MAX,
  SEATS_MAX,
  SEATS_MIN,
  defaultPickupPlace,
  wardsCanAsk,
  type Direction,
} from '../lib/rules'
import {
  LIFTS_QUERY_KEY,
  MY_LIFTS_QUERY_KEY,
  PROFILE_HREF,
  acknowledgeNotice,
  createOffer,
  createRequest,
  fetchSessionLifts,
  proposeLift,
  requestAction,
  sendRequest,
  sessionHref,
  TRANSPORT_COUNTS_QUERY_KEY,
  TRANSPORT_QUERY_KEY,
  withdrawOffer,
  type LiftView,
  type OfferView,
  type RequestAction,
  type RequestView,
  type SessionLifts as SessionLiftsData,
  type WriteOutcome,
} from './lifts-client'
import { missingSheetFields, refusalText, type SheetField } from '../lib/sheet-fields'

const FIELD_CLASS =
  'border-input bg-background focus-visible:ring-ring min-h-11 w-full rounded-md border px-3 text-base focus-visible:ring-2 focus-visible:outline-none'
const CARD_CLASS = 'bg-card flex flex-col gap-2 rounded-lg border p-3'

/** The text of a refused write: the server's translated message for a coded refusal, else a catalog text (#1308). */
function refusalMessage(outcome: Exclude<WriteOutcome, { ok: true }>, t: ReturnType<typeof useT>): string {
  const text = refusalText(outcome)
  return 'message' in text ? text.message : t(text.key)
}

type SheetState =
  | { kind: 'offer'; direction: Direction | 'both' }
  | { kind: 'request'; direction: Direction; targetOfferId: string | null }
  | { kind: 'propose'; request: RequestView }
  | { kind: 'send'; request: RequestView }
  | null

function useDirectionLabel() {
  const t = useT()
  return (direction: Direction) => t(`lifts.direction.${direction}`)
}

export function SessionLifts({ occurrenceId }: { occurrenceId: string }) {
  const t = useT()
  const queryClient = useQueryClient()
  const query = useQuery({
    queryKey: [LIFTS_QUERY_KEY, occurrenceId],
    queryFn: () => fetchSessionLifts(occurrenceId),
    retry: false,
  })
  const [sheet, setSheet] = React.useState<SheetState>(null)
  const [notice, setNotice] = React.useState<(() => void) | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [announcement, setAnnouncement] = React.useState('')
  // True from a write's start until its refresh has finished; see `run` below.
  const writing = React.useRef(false)

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: [LIFTS_QUERY_KEY] })
    await queryClient.invalidateQueries({ queryKey: [MY_LIFTS_QUERY_KEY] })
    // The staff's Transport tab (M-P5) and the session-list badge read the same lifts with their own keys (#978).
    await queryClient.invalidateQueries({ queryKey: [TRANSPORT_QUERY_KEY] })
    await queryClient.invalidateQueries({ queryKey: [TRANSPORT_COUNTS_QUERY_KEY] })
  }

  if (query.isLoading) return <MemberSkeleton shape="rows" label={t('lifts.section.loading')} />
  if (query.isError) {
    return (
      <section className={CARD_CLASS} data-testid="lifts-error">
        <p className="text-sm">{t('lifts.section.error')}</p>
        <Button type="button" variant="outline" className="min-h-11 self-start" onClick={() => void query.refetch()}>
          {t('lifts.actions.retry')}
        </Button>
      </section>
    )
  }
  const load = query.data
  if (!load || load.status === 'hidden') return null
  const data = load.data

  /**
   * Runs a write; a coded refusal is shown as a flash message, and the view refreshes. The buttons stay disabled
   * until that refresh has brought the new lock tokens: released earlier, a quick second click on the same request
   * sent the spent `updatedAt` and the server answered 409 (#1867, lesson
   * `release-row-buttons-after-the-refresh-not-before`).
   */
  const run = async (action: () => Promise<WriteOutcome>, success: string): Promise<WriteOutcome> => {
    writing.current = true
    setBusy(true)
    try {
      const outcome = await action()
      if (outcome.ok) {
        setAnnouncement(success)
        flash(success, 'success')
      } else if (outcome.code === 'lifts_notice_required') {
        flash(t('lifts.errors.lifts_notice_required'), 'error')
      } else {
        flash(refusalMessage(outcome, t), 'error')
      }
      return outcome
    } finally {
      try {
        await refresh()
      } finally {
        writing.current = false
        setBusy(false)
      }
    }
  }

  /** A row action; a click that lands before React re-renders `busy` is dropped unsent. */
  const runRowAction = (action: () => Promise<WriteOutcome>, success: string) => {
    if (writing.current) return
    void run(action, success)
  }

  /** The notice comes before the first write (REQ-LF11). */
  const withNotice = (next: () => void) => {
    if (data.noticeAcknowledged) next()
    else setNotice(() => next)
  }

  return (
    <section aria-labelledby="lifts-title" className="flex flex-col gap-4" data-testid="lifts-section">
      <h2 id="lifts-title" className="text-lg font-semibold">
        {t('lifts.section.title')}
      </h2>
      <p className="sr-only" aria-live="polite" data-testid="lifts-announcement">
        {announcement}
      </p>
      <SectionBody
        data={data}
        busy={busy}
        onOpen={(state) => {
          withNotice(() => {
            setSheet(state)
          })
        }}
        onAction={(request, action, success) => {
          withNotice(() => {
            runRowAction(() => requestAction(request.requestId, action, request.updatedAt), success)
          })
        }}
        onWithdrawOffer={(offer) => {
          withNotice(() => {
            runRowAction(() => withdrawOffer(offer.id, offer.updatedAt), t('lifts.flash.offerWithdrawn'))
          })
        }}
        onCopied={(message) => {
          setAnnouncement(message)
        }}
      />
      <NoticeDialog
        open={notice !== null}
        version={data.noticeVersion}
        onClose={() => {
          setNotice(null)
        }}
        onAccepted={async () => {
          const next = notice
          setNotice(null)
          await refresh()
          next?.()
        }}
      />
      {sheet ? (
        <LiftSheet
          state={sheet}
          data={data}
          busy={busy}
          onClose={() => {
            setSheet(null)
          }}
          onSubmit={async (action, success) => {
            const outcome = await run(action, success)
            if (outcome.ok) setSheet(null)
            return outcome
          }}
        />
      ) : null}
    </section>
  )
}

type Decision = { requestId: string; updatedAt: string }

function SectionBody({
  data,
  busy,
  onOpen,
  onAction,
  onWithdrawOffer,
  onCopied,
}: {
  data: SessionLiftsData
  busy: boolean
  onOpen: (state: NonNullable<SheetState>) => void
  onAction: (request: Decision, action: RequestAction, success: string) => void
  onWithdrawOffer: (offer: OfferView) => void
  onCopied: (message: string) => void
}) {
  const t = useT()
  const directionLabel = useDirectionLabel()
  if (data.role.minor) {
    return data.myLifts.length > 0 ? (
      <ul className="flex flex-col gap-3">
        {data.myLifts.map((lift) => (
          <MyLiftCard key={lift.requestId} lift={lift} busy readOnly onAction={onAction} />
        ))}
      </ul>
    ) : (
      <p className="text-muted-foreground text-sm" data-testid="lifts-empty">
        {t('lifts.section.teenEmpty')}
      </p>
    )
  }
  if (!data.consent.granted) {
    return (
      <Notice data-testid="lifts-consent-prompt">
        <p className="max-w-prose">{t('lifts.section.consentPrompt')}</p>
        <Link href={PROFILE_HREF} className="text-primary inline-flex min-h-11 items-center underline">
          {t('lifts.section.consentLink')}
        </Link>
      </Notice>
    )
  }
  const closed = data.session.closed
  const requestById = new Map(data.openRequests.map((row) => [row.id, row]))
  const offerById = new Map(data.offers.map((row) => [row.id, row]))
  const nothing = data.offers.length === 0 && data.openRequests.length === 0 && data.myLifts.length === 0
  return (
    <>
      {data.session.cancelled ? (
        <Notice data-testid="lifts-cancelled">
          <p>{t('lifts.section.cancelled')}</p>
        </Notice>
      ) : closed ? (
        <Notice data-testid="lifts-closed">
          <p>{t('lifts.section.closed')}</p>
        </Notice>
      ) : null}
      <dl className="grid grid-cols-2 gap-2">
        {(['to', 'from'] as const).map((direction) => (
          <div key={direction} className={CARD_CLASS}>
            <dt className="text-muted-foreground text-xs">{directionLabel(direction)}</dt>
            <dd className="text-sm font-semibold" data-testid={`lifts-free-${direction}`}>
              {t('lifts.section.freeSeats', { count: data.directions[direction].freeSeats })}
            </dd>
          </div>
        ))}
      </dl>
      {data.myLifts.length > 0 ? (
        <div className="flex flex-col gap-2">
          <h3 className="font-semibold">{t('lifts.section.myLifts')}</h3>
          <ul className="flex flex-col gap-3">
            {data.myLifts.map((lift) => (
              <MyLiftCard key={lift.requestId} lift={lift} busy={busy || closed} onAction={onAction} />
            ))}
          </ul>
        </div>
      ) : null}
      {data.decisions.length > 0 ? (
        <div className="flex flex-col gap-2">
          <h3 className="font-semibold">{t('lifts.section.decisions', { count: data.decisions.length })}</h3>
          <ul className="flex flex-col gap-3">
            {data.decisions.map((decision) => {
              const request = requestById.get(decision.requestId)
              if (decision.kind === 'confirm_change' || !request) return null
              const offer = request.proposedOfferId ? offerById.get(request.proposedOfferId) : undefined
              return (
                <li
                  key={decision.requestId}
                  className={CARD_CLASS}
                  data-testid="lifts-decision"
                  data-kind={decision.kind}
                >
                  <RequestSummary request={request} />
                  {decision.kind === 'answer_proposal' && offer ? (
                    <p className="text-sm">
                      {t('lifts.section.proposalBy', {
                        name: offer.driverName,
                        time: offer.pickupTime,
                        place: offer.pickupPlace,
                      })}
                    </p>
                  ) : null}
                  {decision.kind === 'choose_driver' ? <p className="text-sm">{t('lifts.section.returned')}</p> : null}
                  <div className="flex flex-wrap gap-2">
                    {decision.kind === 'answer_request' ? (
                      <>
                        <ActionButton
                          testId="lifts-accept"
                          disabled={busy || closed}
                          onClick={() => {
                            onAction(
                              { requestId: request.id, updatedAt: request.updatedAt },
                              'accept',
                              t('lifts.flash.accepted'),
                            )
                          }}
                        >
                          {t('lifts.actions.accept')}
                        </ActionButton>
                        <ActionButton
                          testId="lifts-decline"
                          variant="outline"
                          disabled={busy || closed}
                          onClick={() => {
                            onAction(
                              { requestId: request.id, updatedAt: request.updatedAt },
                              'decline',
                              t('lifts.flash.declined'),
                            )
                          }}
                        >
                          {t('lifts.actions.decline')}
                        </ActionButton>
                      </>
                    ) : null}
                    {decision.kind === 'answer_proposal' ? (
                      <>
                        <ActionButton
                          testId="lifts-accept-proposal"
                          disabled={busy || closed}
                          onClick={() => {
                            onAction(
                              { requestId: request.id, updatedAt: request.updatedAt },
                              'accept-proposal',
                              t('lifts.flash.accepted'),
                            )
                          }}
                        >
                          {t('lifts.actions.accept')}
                        </ActionButton>
                        <ActionButton
                          testId="lifts-decline-proposal"
                          variant="outline"
                          disabled={busy || closed}
                          onClick={() => {
                            onAction(
                              { requestId: request.id, updatedAt: request.updatedAt },
                              'decline-proposal',
                              t('lifts.flash.declined'),
                            )
                          }}
                        >
                          {t('lifts.actions.decline')}
                        </ActionButton>
                      </>
                    ) : null}
                    {decision.kind === 'choose_driver' ? (
                      <>
                        <ActionButton
                          testId="lifts-send"
                          disabled={busy || closed}
                          onClick={() => {
                            onOpen({ kind: 'send', request })
                          }}
                        >
                          {t('lifts.actions.sendAgain')}
                        </ActionButton>
                        <ActionButton
                          testId="lifts-request-withdraw"
                          variant="outline"
                          disabled={busy || closed}
                          onClick={() => {
                            onAction(
                              { requestId: request.id, updatedAt: request.updatedAt },
                              'withdraw',
                              t('lifts.flash.requestWithdrawn'),
                            )
                          }}
                        >
                          {t('lifts.actions.withdraw')}
                        </ActionButton>
                      </>
                    ) : null}
                  </div>
                </li>
              )
            })}
          </ul>
        </div>
      ) : null}
      <div className="flex flex-col gap-2">
        <h3 className="font-semibold">{t('lifts.section.offers')}</h3>
        {data.offers.length === 0 ? (
          <p className="text-muted-foreground text-sm" data-testid="lifts-no-offers">
            {t('lifts.section.noOffers')}
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {data.offers.map((offer) => (
              <li key={offer.id} className={CARD_CLASS} data-testid="lifts-offer" data-mine={String(offer.mine)}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{offer.driverName}</span>
                  <StatusTag status={offer.freeSeats > 0 ? 'info' : 'neutral'}>
                    {t('lifts.section.offerSeats', { free: offer.freeSeats, seats: offer.seats })}
                  </StatusTag>
                </div>
                <p className="text-sm">
                  {directionLabel(offer.direction)} · {offer.pickupTime} · {offer.pickupPlace}
                </p>
                {offer.note ? <p className="text-muted-foreground text-sm break-words">{offer.note}</p> : null}
                {!closed ? (
                  <div className="flex flex-wrap gap-2">
                    {offer.mine ? (
                      <ActionButton
                        testId="lifts-offer-withdraw"
                        variant="outline"
                        disabled={busy}
                        onClick={() => {
                          onWithdrawOffer(offer)
                        }}
                      >
                        {t('lifts.actions.withdrawOffer')}
                      </ActionButton>
                    ) : data.myWardsOnRoster.length > 0 && !wardsCanAsk(data.myWardsOnRoster, offer.direction) ? (
                      <p className="text-muted-foreground text-sm" data-testid="lifts-ask-offer-done">
                        {t('lifts.section.wardsAsked')}
                      </p>
                    ) : data.myWardsOnRoster.length > 0 && offer.freeSeats > 0 ? (
                      <ActionButton
                        testId="lifts-ask-offer"
                        variant="outline"
                        disabled={busy}
                        onClick={() => {
                          onOpen({ kind: 'request', direction: offer.direction, targetOfferId: offer.id })
                        }}
                      >
                        {t('lifts.actions.askThisDriver')}
                      </ActionButton>
                    ) : null}
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="flex flex-col gap-2">
        <h3 className="font-semibold">{t('lifts.section.requests')}</h3>
        {data.openRequests.filter((row) => !data.decisions.some((decision) => decision.requestId === row.id)).length ===
        0 ? (
          <p className="text-muted-foreground text-sm">{t('lifts.section.noRequests')}</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {data.openRequests
              .filter((row) => !data.decisions.some((decision) => decision.requestId === row.id))
              .map((request) => (
                <li
                  key={request.id}
                  className={CARD_CLASS}
                  data-testid="lifts-request"
                  data-mine={String(request.mine)}
                >
                  <RequestSummary request={request} />
                  {!closed ? (
                    <div className="flex flex-wrap gap-2">
                      {request.mine ? (
                        <ActionButton
                          testId="lifts-request-withdraw"
                          variant="outline"
                          disabled={busy}
                          onClick={() => {
                            onAction(
                              { requestId: request.id, updatedAt: request.updatedAt },
                              'withdraw',
                              t('lifts.flash.requestWithdrawn'),
                            )
                          }}
                        >
                          {t('lifts.actions.withdraw')}
                        </ActionButton>
                      ) : request.status === 'open' && request.audience === 'circle' ? (
                        <ActionButton
                          testId="lifts-propose"
                          disabled={busy}
                          onClick={() => {
                            onOpen({ kind: 'propose', request })
                          }}
                        >
                          {t('lifts.actions.propose')}
                        </ActionButton>
                      ) : null}
                    </div>
                  ) : null}
                </li>
              ))}
          </ul>
        )}
      </div>
      {nothing && !closed ? (
        <p className="text-muted-foreground text-sm" data-testid="lifts-empty">
          {t(data.myWardsOnRoster.length > 0 ? 'lifts.section.empty' : 'lifts.section.emptyOfferOnly')}
        </p>
      ) : null}
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {!closed ? (
          <>
            <Button
              type="button"
              className="min-h-11 w-full sm:w-auto"
              data-testid="lifts-offer-open"
              disabled={busy}
              onClick={() => {
                onOpen({ kind: 'offer', direction: 'to' })
              }}
            >
              {t('lifts.actions.offer')}
            </Button>
            {data.myWardsOnRoster.length > 0 ? (
              <Button
                type="button"
                variant="outline"
                className="min-h-11 w-full sm:w-auto"
                data-testid="lifts-request-open"
                disabled={busy}
                onClick={() => {
                  onOpen({ kind: 'request', direction: 'to', targetOfferId: null })
                }}
              >
                {t('lifts.actions.ask')}
              </Button>
            ) : null}
          </>
        ) : null}
        <CopySummaryButton data={data} onCopied={onCopied} />
      </div>
    </>
  )
}

function ActionButton({
  testId,
  variant,
  disabled,
  onClick,
  children,
}: {
  testId: string
  variant?: 'outline'
  disabled: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <Button
      type="button"
      variant={variant}
      className="min-h-11"
      data-testid={testId}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </Button>
  )
}

function RequestSummary({ request }: { request: RequestView }) {
  const t = useT()
  const directionLabel = useDirectionLabel()
  return (
    <>
      <p className="text-sm">
        <span className="font-medium" data-testid="lifts-request-who">
          {t('lifts.section.requestFor', { name: request.requesterName, children: request.passengers.join(', ') })}
        </span>
        {' · '}
        {directionLabel(request.direction)}
      </p>
      <p className="text-muted-foreground text-sm break-words">{request.pickupPlace}</p>
      {request.message ? <p className="text-muted-foreground text-sm break-words">{request.message}</p> : null}
    </>
  )
}

function MyLiftCard({
  lift,
  busy,
  readOnly,
  onAction,
}: {
  lift: LiftView
  busy: boolean
  readOnly?: boolean
  onAction: (request: Decision, action: RequestAction, success: string) => void
}) {
  const t = useT()
  const directionLabel = useDirectionLabel()
  const decision = { requestId: lift.requestId, updatedAt: lift.updatedAt }
  return (
    <li className={CARD_CLASS} data-testid="lifts-my-lift" data-role={lift.role}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium">{directionLabel(lift.direction)}</span>
        <StatusTag status={lift.needsConfirmation ? 'warning' : 'success'}>
          {t(lift.needsConfirmation ? 'lifts.status.needsConfirmation' : 'lifts.status.agreed')}
        </StatusTag>
      </div>
      <p className="text-sm">{t('lifts.section.driver', { name: lift.driverName })}</p>
      <p className="text-sm">
        {lift.pickupTime} · {lift.pickupPlace}
      </p>
      {lift.passengers.length > 0 ? (
        <p className="text-muted-foreground text-sm">
          {t('lifts.section.passengers', { names: lift.passengers.join(', ') })}
        </p>
      ) : null}
      {!readOnly && lift.counterpartName ? (
        <p className="text-sm" data-testid="lifts-counterpart">
          {lift.counterpartName}
          {lift.counterpartPhone ? ` · ${lift.counterpartPhone}` : ''}
        </p>
      ) : null}
      {!readOnly && lift.counterpartName && !lift.counterpartPhone ? (
        <p className="text-muted-foreground text-sm" data-testid="lifts-no-phone">
          {t('lifts.section.noPhone')}
        </p>
      ) : null}
      {!readOnly ? (
        <div className="flex flex-wrap gap-2">
          {lift.counterpartPhone ? (
            <a
              href={`tel:${lift.counterpartPhone.replace(/\s+/g, '')}`}
              className="bg-primary text-primary-foreground focus-visible:ring-ring inline-flex min-h-11 items-center rounded-md px-4 text-sm font-medium focus-visible:ring-2 focus-visible:outline-none"
              data-testid="lifts-call"
            >
              {t('lifts.actions.call')}
            </a>
          ) : null}
          {lift.myConfirmationNeeded ? (
            <ActionButton
              testId="lifts-confirm"
              disabled={busy}
              onClick={() => {
                onAction(decision, 'confirm', t('lifts.flash.confirmed'))
              }}
            >
              {t('lifts.actions.confirm')}
            </ActionButton>
          ) : null}
          <ActionButton
            testId="lifts-end"
            variant="outline"
            disabled={busy}
            onClick={() => {
              onAction(decision, 'end', t('lifts.flash.ended'))
            }}
          >
            {t(lift.role === 'driver' ? 'lifts.actions.drop' : 'lifts.actions.cancelLift')}
          </ActionButton>
        </div>
      ) : null}
    </li>
  )
}

function CopySummaryButton({ data, onCopied }: { data: SessionLiftsData; onCopied: (message: string) => void }) {
  const t = useT()
  const locale = useLocale()
  const directionLabel = useDirectionLabel()
  const copy = async () => {
    const when = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }).format(
      new Date(data.session.startAt),
    )
    const text = chatSummary(
      {
        offers: data.offers.map((offer) => ({
          direction: offer.direction,
          driverName: offer.driverName,
          freeSeats: offer.freeSeats,
          seats: offer.seats,
          pickupPlace: offer.pickupPlace,
          pickupTime: offer.pickupTime,
        })),
        openRequests: data.openRequests.filter((row) => row.status === 'open' && row.audience === 'circle').length,
        link: `${window.location.origin}${sessionHref(data.session.id)}`,
      },
      {
        title: t('lifts.summary.title', { when }),
        direction: directionLabel,
        offer: (offer) =>
          t('lifts.summary.offer', {
            driver: offer.driverName,
            free: offer.freeSeats,
            seats: offer.seats,
            place: offer.pickupPlace,
            time: offer.pickupTime,
          }),
        none: t('lifts.summary.none'),
        footer: (count, link) => t('lifts.summary.footer', { count, link }),
      },
    )
    try {
      await navigator.clipboard.writeText(text)
      const message = t('lifts.summary.copied')
      flash(message, 'success')
      onCopied(message)
    } catch {
      flash(t('lifts.summary.copyFailed'), 'error')
    }
  }
  return (
    <Button
      type="button"
      variant="outline"
      className="min-h-11 w-full sm:w-auto"
      data-testid="lifts-copy-summary"
      onClick={() => void copy()}
    >
      {t('lifts.actions.copySummary')}
    </Button>
  )
}

function NoticeDialog({
  open,
  version,
  onClose,
  onAccepted,
}: {
  open: boolean
  version: string
  onClose: () => void
  onAccepted: () => Promise<void>
}) {
  const t = useT()
  const [pending, setPending] = React.useState(false)
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <DialogContent closeAriaLabel={t('lifts.actions.close')} data-testid="lifts-notice">
        <DialogHeader>
          <DialogTitle>{t('lifts.notice.title')}</DialogTitle>
          <DialogDescription>{t('lifts.notice.text')}</DialogDescription>
        </DialogHeader>
        <DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
          <Button type="button" variant="outline" className="min-h-11" disabled={pending} onClick={onClose}>
            {t('lifts.actions.cancel')}
          </Button>
          <Button
            type="button"
            className="min-h-11"
            data-testid="lifts-notice-accept"
            disabled={pending}
            onClick={() => {
              setPending(true)
              void acknowledgeNotice(version)
                .then(async (outcome) => {
                  if (outcome.ok) await onAccepted()
                  else flash(refusalMessage(outcome, t), 'error')
                })
                .finally(() => {
                  setPending(false)
                })
            }}
          >
            {t('lifts.notice.accept')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function FieldError({ id, message }: { id: string; message: string | null }) {
  if (!message) return null
  return (
    <p id={id} className="text-destructive text-sm" role="alert" data-testid="lifts-sheet-problem">
      {message}
    </p>
  )
}

/** M-P2: the offer, request, proposal and "send again" sheets, one at a time. */
function LiftSheet({
  state,
  data,
  busy,
  onClose,
  onSubmit,
}: {
  state: NonNullable<SheetState>
  data: SessionLiftsData
  busy: boolean
  onClose: () => void
  onSubmit: (action: () => Promise<WriteOutcome>, success: string) => Promise<WriteOutcome>
}) {
  const t = useT()
  const id = React.useId()
  const directionLabel = useDirectionLabel()
  const occurrenceId = data.session.id
  const fixedDirection = state.kind === 'propose' || state.kind === 'send' ? state.request.direction : null
  const [direction, setDirection] = React.useState<Direction | 'both'>(
    state.kind === 'offer' || state.kind === 'request' ? state.direction : (fixedDirection ?? 'to'),
  )
  const sheetDirection: Direction = direction === 'both' ? 'to' : direction
  const myOffer = data.offers.find((offer) => offer.mine && offer.direction === (fixedDirection ?? sheetDirection))
  const [seats, setSeats] = React.useState(3)
  const initialTarget = state.kind === 'request' && state.targetOfferId ? state.targetOfferId : ''
  // #976: the place starts from the chosen offer (else the session's place for "from") and follows the direction and
  // the offer chosen under "Send to" until the member edits it.
  const placeFor = (dir: Direction, offerId: string) =>
    defaultPickupPlace(
      dir,
      offerId ? data.offers.find((offer) => offer.id === offerId)?.pickupPlace : null,
      data.session.place,
    )
  const [place, setPlace] = React.useState(() => placeFor(sheetDirection, initialTarget))
  const [time, setTime] = React.useState('')
  const [returnTime, setReturnTime] = React.useState('')
  const [note, setNote] = React.useState('')
  const [children, setChildren] = React.useState<string[]>(() =>
    data.myWardsOnRoster.filter((ward) => !ward.busy.includes(sheetDirection)).map((ward) => ward.personId),
  )
  const [target, setTarget] = React.useState<string>(initialTarget)
  const followPlace = (dir: Direction, offerId: string) => {
    const previous = placeFor(sheetDirection, target)
    setPlace((current) => (current.trim() === '' || current === previous ? placeFor(dir, offerId) : current))
  }
  const [problem, setProblem] = React.useState<string | null>(null)
  const [fieldProblems, setFieldProblems] = React.useState<FieldProblem[]>([])
  const offersFor = (dir: Direction, passengers: number) =>
    data.offers.filter((offer) => !offer.mine && offer.direction === dir && offer.freeSeats >= Math.max(1, passengers))

  const needsOfferFields = state.kind === 'offer' || (state.kind === 'propose' && !myOffer)
  const titleKey = {
    offer: 'lifts.sheet.offerTitle',
    request: 'lifts.sheet.requestTitle',
    propose: 'lifts.sheet.proposeTitle',
    send: 'lifts.sheet.sendTitle',
  }[state.kind]

  const fieldNeeds = {
    place: needsOfferFields || state.kind === 'request',
    time: needsOfferFields,
    returnTime: state.kind === 'offer' && direction === 'both',
  }
  const fieldIds: Record<SheetField, string> = {
    place: `${id}-place`,
    time: `${id}-time`,
    returnTime: `${id}-return-time`,
  }
  const fieldErrorKeys: Record<SheetField, string> = {
    place: 'lifts.sheet.placeRequired',
    time: 'lifts.sheet.timeRequired',
    returnTime: 'lifts.sheet.returnTimeRequired',
  }
  const clearProblem = (field: SheetField) => {
    setFieldProblems((current) => current.filter((entry) => entry.fieldId !== fieldIds[field]))
  }

  const submit = async () => {
    setProblem(null)
    // #1308: a required field left empty is named at the field and no request goes out.
    const empty = missingSheetFields({ place, time, returnTime }, fieldNeeds).map((field) => ({
      fieldId: fieldIds[field],
      message: t(fieldErrorKeys[field]),
    }))
    setFieldProblems(empty)
    if (empty.length > 0) {
      focusFirstProblem(empty)
      return
    }
    let outcome: WriteOutcome
    if (state.kind === 'offer') {
      outcome = await onSubmit(
        () =>
          createOffer({
            occurrenceId,
            direction,
            seats,
            pickupPlace: place,
            pickupTime: time,
            note: note || null,
            ...(direction === 'both' ? { returnPickupTime: returnTime } : {}),
          }),
        t('lifts.flash.offered'),
      )
    } else if (state.kind === 'request') {
      outcome = await onSubmit(
        () =>
          createRequest({
            occurrenceId,
            direction: sheetDirection,
            passengerPersonIds: children,
            pickupPlace: place,
            message: note || null,
            targetOfferId: target || null,
          }),
        t('lifts.flash.requested'),
      )
    } else if (state.kind === 'propose') {
      outcome = await onSubmit(
        () =>
          proposeLift(
            state.request.id,
            myOffer
              ? { offerId: myOffer.id }
              : { newOffer: { seats, pickupPlace: place, pickupTime: time, note: note || null } },
            state.request.updatedAt,
          ),
        t('lifts.flash.proposed'),
      )
    } else {
      outcome = await onSubmit(
        () => sendRequest(state.request.id, target || null, state.request.updatedAt),
        t('lifts.flash.sent'),
      )
    }
    if (!outcome.ok) {
      setProblem(
        outcome.code === 'lifts_seats_full' && state.kind === 'request'
          ? t('lifts.sheet.seatsGone')
          : refusalMessage(outcome, t),
      )
    }
  }

  const problemId = `${id}-problem`
  const formId = `${id}-form`
  return (
    <Sheet
      open
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <SheetContent
        side="bottom"
        className="max-h-dvh rounded-t-xl"
        closeLabel={t('lifts.actions.close')}
        data-testid={`lifts-${state.kind}-sheet`}
      >
        <SheetHeader>
          <SheetTitle>{t(titleKey)}</SheetTitle>
          <SheetDescription>{t('lifts.sheet.placeHint')}</SheetDescription>
        </SheetHeader>
        <form
          id={formId}
          noValidate
          className="flex min-h-0 flex-col gap-3 overflow-y-auto px-4 pb-2"
          aria-describedby={problem ? problemId : undefined}
          onSubmit={(event) => {
            event.preventDefault()
            void submit()
          }}
        >
          {state.kind === 'propose' || state.kind === 'send' ? <RequestSummary request={state.request} /> : null}
          {state.kind === 'offer' || state.kind === 'request' ? (
            <div className="flex flex-col gap-1">
              <Label htmlFor={`${id}-direction`}>{t('lifts.sheet.direction')}</Label>
              <select
                id={`${id}-direction`}
                className={FIELD_CLASS}
                value={direction}
                data-testid="lifts-field-direction"
                onChange={(event) => {
                  const next = event.target.value as Direction | 'both'
                  setDirection(next)
                  setTarget('')
                  followPlace(next === 'both' ? 'to' : next, '')
                }}
              >
                <option value="to">{directionLabel('to')}</option>
                <option value="from">{directionLabel('from')}</option>
                {state.kind === 'offer' ? <option value="both">{t('lifts.direction.both')}</option> : null}
              </select>
            </div>
          ) : null}
          {state.kind === 'request' ? (
            <fieldset className="flex flex-col gap-2">
              <legend className="text-sm font-medium">{t('lifts.sheet.children')}</legend>
              {data.myWardsOnRoster.map((ward) => (
                <label key={ward.personId} className="flex min-h-11 items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="size-5"
                    data-testid="lifts-field-child"
                    checked={children.includes(ward.personId)}
                    disabled={ward.busy.includes(sheetDirection)}
                    onChange={(event) => {
                      setChildren((current) =>
                        event.target.checked
                          ? [...current, ward.personId]
                          : current.filter((personId) => personId !== ward.personId),
                      )
                    }}
                  />
                  {ward.name}
                </label>
              ))}
            </fieldset>
          ) : null}
          {state.kind === 'request' || state.kind === 'send' ? (
            <div className="flex flex-col gap-1">
              <Label htmlFor={`${id}-target`}>{t('lifts.sheet.target')}</Label>
              <select
                id={`${id}-target`}
                className={FIELD_CLASS}
                value={target}
                data-testid="lifts-field-target"
                onChange={(event) => {
                  setTarget(event.target.value)
                  followPlace(sheetDirection, event.target.value)
                }}
              >
                <option value="">{t('lifts.sheet.targetAll')}</option>
                {offersFor(
                  sheetDirection,
                  state.kind === 'send' ? state.request.passengers.length : children.length,
                ).map((offer) => (
                  <option key={offer.id} value={offer.id}>
                    {t('lifts.sheet.targetOffer', {
                      name: offer.driverName,
                      time: offer.pickupTime,
                      free: offer.freeSeats,
                    })}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          {state.kind === 'propose' && myOffer ? (
            <p className="text-sm">
              {t('lifts.sheet.withMyOffer', { time: myOffer.pickupTime, place: myOffer.pickupPlace })}
            </p>
          ) : null}
          {needsOfferFields ? (
            <div className="flex flex-col gap-1">
              <Label htmlFor={`${id}-seats`}>{t('lifts.sheet.seats')}</Label>
              <input
                id={`${id}-seats`}
                type="number"
                min={SEATS_MIN}
                max={SEATS_MAX}
                className={FIELD_CLASS}
                value={seats}
                data-testid="lifts-field-seats"
                onChange={(event) => {
                  setSeats(Number(event.target.value))
                }}
              />
            </div>
          ) : null}
          {needsOfferFields || state.kind === 'request' ? (
            <div className="flex flex-col gap-1">
              <Label htmlFor={`${id}-place`}>{t('lifts.sheet.place')}</Label>
              <input
                id={`${id}-place`}
                className={FIELD_CLASS}
                value={place}
                maxLength={PICKUP_PLACE_MAX}
                required
                {...fieldProblemProps(fieldProblems, fieldIds.place, `${id}-place-hint`)}
                data-testid="lifts-field-place"
                onChange={(event) => {
                  setPlace(event.target.value)
                  clearProblem('place')
                }}
              />
              <FieldErrorMessage
                fieldId={fieldIds.place}
                message={problemOf(fieldProblems, fieldIds.place)}
                data-testid="lifts-field-place-error"
              />
              <p id={`${id}-place-hint`} className="text-muted-foreground text-xs">
                {t('lifts.sheet.placeCount', { count: place.length, max: PICKUP_PLACE_MAX })}
              </p>
            </div>
          ) : null}
          {needsOfferFields ? (
            <div className="flex flex-col gap-1">
              <Label htmlFor={`${id}-time`}>{t('lifts.sheet.time')}</Label>
              <input
                id={`${id}-time`}
                type="time"
                className={FIELD_CLASS}
                value={time}
                required
                {...fieldProblemProps(fieldProblems, fieldIds.time)}
                data-testid="lifts-field-time"
                onChange={(event) => {
                  setTime(event.target.value)
                  clearProblem('time')
                }}
              />
              <FieldErrorMessage
                fieldId={fieldIds.time}
                message={problemOf(fieldProblems, fieldIds.time)}
                data-testid="lifts-field-time-error"
              />
            </div>
          ) : null}
          {state.kind === 'offer' && direction === 'both' ? (
            <div className="flex flex-col gap-1">
              <Label htmlFor={`${id}-return-time`}>{t('lifts.sheet.returnTime')}</Label>
              <input
                id={`${id}-return-time`}
                type="time"
                className={FIELD_CLASS}
                value={returnTime}
                required
                {...fieldProblemProps(fieldProblems, fieldIds.returnTime)}
                data-testid="lifts-field-return-time"
                onChange={(event) => {
                  setReturnTime(event.target.value)
                  clearProblem('returnTime')
                }}
              />
              <FieldErrorMessage
                fieldId={fieldIds.returnTime}
                message={problemOf(fieldProblems, fieldIds.returnTime)}
                data-testid="lifts-field-return-time-error"
              />
            </div>
          ) : null}
          {needsOfferFields || state.kind === 'request' ? (
            <div className="flex flex-col gap-1">
              <Label htmlFor={`${id}-note`}>
                {t(state.kind === 'request' ? 'lifts.sheet.message' : 'lifts.sheet.note')}
              </Label>
              <textarea
                id={`${id}-note`}
                className={`${FIELD_CLASS} py-2`}
                rows={2}
                value={note}
                maxLength={NOTE_MAX}
                data-testid="lifts-field-note"
                onChange={(event) => {
                  setNote(event.target.value)
                }}
              />
            </div>
          ) : null}
          <FieldError id={problemId} message={problem} />
        </form>
        <SheetFooter>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 w-full sm:w-auto"
            disabled={busy}
            onClick={onClose}
          >
            {t('lifts.actions.cancel')}
          </Button>
          <Button
            type="submit"
            form={formId}
            className="min-h-11 w-full sm:w-auto"
            data-testid="lifts-sheet-submit"
            disabled={busy}
          >
            {t(
              state.kind === 'offer'
                ? 'lifts.actions.publish'
                : state.kind === 'propose'
                  ? 'lifts.actions.propose'
                  : 'lifts.actions.send',
            )}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
