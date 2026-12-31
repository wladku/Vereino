'use client'
// The member "Duties" section of `/club/occurrences/[id]` (volunteer duty spec M-D1, REQ-VD03, REQ-VD04, REQ-VD05;
// phase 1, #1126): every slot the caller may take or read with its window in the club zone, its free places or state
// (open, full, cancelled, closed), the volunteers as "Anna K.", the notes, **Sign me up** (the first time in this
// browser after the who-sees-what text, Q-VD04) and **Withdraw** until the cut-off; after it **Ask for a swap**, and
// an eligible person not on the slot sees **I'll take over** on a swap request (phase 3, REQ-VD11, #1128); a person
// staff assigned sees the assignment with its deadline, **Accept** and **Decline** (phase 4, REQ-VD14, #1129). A minor
// participant reads the slots without actions. Nothing renders without `duties.use`, while duties are off, for a
// session the caller may not read, or when it has no slots. Phone first (375 px).
import * as React from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Button } from '@open-mercato/ui/primitives/button'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { MemberSkeleton, StatusTag } from '@vereino/ui'
import {
  DUTIES_QUERY_KEY,
  DUTIES_USE_FEATURE,
  acceptAssignment,
  declineAssignment,
  markPrivacySeen,
  privacySeen,
  requestSwap,
  signUp,
  takeOver,
  withdraw,
  type SlotView,
  type WriteOutcome,
} from './duties-client'
import {
  AssignmentWaiting,
  CARD_CLASS,
  ConfirmDialog,
  SlotProblemText,
  SlotStateTag,
  EventSlotLine,
  SlotWindow,
  problemOf,
  slotState,
  type SlotProblem,
} from './slot-parts'
import { useClubTimeZone, useSessionDuties } from './use-session-duties'

type Pending = { kind: 'privacy' | 'withdraw' | 'swap' | 'takeOver' | 'decline'; slot: SlotView } | null

export function SessionDuties({ occurrenceId }: { occurrenceId: string }) {
  const t = useT()
  const queryClient = useQueryClient()
  const timeZone = useClubTimeZone()
  const { gateOpen, view } = useSessionDuties(occurrenceId, DUTIES_USE_FEATURE)
  const [pending, setPending] = React.useState<Pending>(null)
  const [busy, setBusy] = React.useState(false)
  const [announcement, setAnnouncement] = React.useState('')
  const [problems, setProblems] = React.useState<Record<string, SlotProblem | null>>({})

  if (!gateOpen) return null
  if (view.isLoading) return <MemberSkeleton shape="rows" label={t('duties.club.loading')} />
  if (view.isError) {
    return (
      <section className={CARD_CLASS} data-testid="duties-error">
        <p className="text-sm">{t('duties.club.error')}</p>
        <Button type="button" variant="outline" className="min-h-11 self-start" onClick={() => void view.refetch()}>
          {t('duties.club.retry')}
        </Button>
      </section>
    )
  }
  const data = view.data
  if (!data || data.slots.length === 0) return null

  const refresh = () => queryClient.invalidateQueries({ queryKey: [DUTIES_QUERY_KEY] })

  const run = async (slot: SlotView, action: () => Promise<WriteOutcome>, success: string) => {
    setBusy(true)
    setProblems((current) => ({ ...current, [slot.id]: null }))
    try {
      const outcome = await action()
      if (outcome.ok) setAnnouncement(success)
      else setProblems((current) => ({ ...current, [slot.id]: problemOf(outcome, t) }))
    } finally {
      setBusy(false)
      setPending(null)
      await refresh()
    }
  }

  const doSignUp = (slot: SlotView) => run(slot, () => signUp(slot.id), t('duties.club.signedUp'))

  return (
    <section aria-labelledby="duties-title" className="flex flex-col gap-3" data-testid="duties-session">
      <h2 id="duties-title" className="text-lg font-semibold">
        {t('duties.club.title')}
      </h2>
      <p className="sr-only" aria-live="polite" data-testid="duties-live">
        {announcement}
      </p>
      {data.minor ? <p className="text-muted-foreground max-w-prose text-sm">{t('duties.club.minor')}</p> : null}
      <ul className="flex flex-col gap-2" aria-labelledby="duties-title">
        {data.slots.map((slot) => {
          const state = slotState(slot)
          const live = state === 'open' || state === 'full'
          const titleId = `duties-slot-${slot.id}`
          return (
            <li
              key={slot.id}
              className={CARD_CLASS}
              data-testid="duties-slot"
              data-slot-id={slot.id}
              data-state={state}
              aria-labelledby={titleId}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="flex flex-wrap items-baseline gap-x-2">
                  <span id={titleId} className="font-medium">
                    {slot.name}
                  </span>
                  <SlotWindow slot={slot} timeZone={timeZone} />
                </p>
                <SlotStateTag slot={slot} />
              </div>
              <EventSlotLine slot={slot} eventName={data.clubEvent?.name ?? null} />
              {slot.notes ? <p className="text-sm break-words whitespace-pre-line">{slot.notes}</p> : null}
              {slot.volunteers.length > 0 ? (
                <ul className="flex flex-wrap gap-x-3 gap-y-1 text-sm" aria-label={t('duties.club.volunteers')}>
                  {slot.volunteers.map((volunteer, index) => (
                    <li key={`${volunteer.name}-${String(index)}`} className="flex flex-wrap items-center gap-1">
                      {volunteer.mine ? t('duties.club.volunteerMine', { name: volunteer.name }) : volunteer.name}
                      {volunteer.status === 'swap_requested' ? (
                        <StatusTag status="neutral">{t('duties.club.state.swapRequested')}</StatusTag>
                      ) : null}
                      {volunteer.status === 'proposed' ? (
                        <StatusTag status={volunteer.mine ? 'warning' : 'neutral'}>
                          {t('duties.club.state.assignmentWaiting')}
                        </StatusTag>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : null}
              {!data.minor && slot.mySignup && live ? (
                slot.mySignup.status === 'proposed' ? (
                  <AssignmentWaiting
                    expiresAt={slot.mySignup.expiresAt}
                    timeZone={timeZone}
                    describedBy={titleId}
                    busy={busy}
                    onAccept={() => {
                      const signup = slot.mySignup
                      if (!signup) return
                      void run(slot, () => acceptAssignment(signup.id, signup.updatedAt), t('duties.club.accepted'))
                    }}
                    onDecline={() => {
                      setPending({ kind: 'decline', slot })
                    }}
                  />
                ) : slot.mySignup.status === 'swap_requested' ? (
                  <p className="text-sm" data-testid="duties-swap-requested">
                    {t('duties.club.swapRequested')}
                  </p>
                ) : slot.mySignup.afterCutoff ? (
                  <div className="flex flex-col gap-2">
                    <p className="text-muted-foreground text-sm" data-testid="duties-after-cutoff">
                      {t('duties.club.afterCutoffSwap')}
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11 self-start"
                      data-testid="duties-request-swap"
                      aria-describedby={titleId}
                      disabled={busy}
                      onClick={() => {
                        setPending({ kind: 'swap', slot })
                      }}
                    >
                      {t('duties.club.requestSwap')}
                    </Button>
                  </div>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11 self-start"
                    data-testid="duties-withdraw"
                    aria-describedby={titleId}
                    disabled={busy}
                    onClick={() => {
                      setPending({ kind: 'withdraw', slot })
                    }}
                  >
                    {t('duties.club.withdraw')}
                  </Button>
                )
              ) : null}
              {!data.minor && !slot.mySignup && slot.takeOver ? (
                <Button
                  type="button"
                  className="min-h-11 self-start"
                  data-testid="duties-take-over"
                  aria-describedby={titleId}
                  disabled={busy}
                  onClick={() => {
                    setPending({ kind: 'takeOver', slot })
                  }}
                >
                  {t('duties.club.takeOver')}
                </Button>
              ) : null}
              {!data.minor && !slot.mySignup && slot.canSignUp ? (
                <Button
                  type="button"
                  className="min-h-11 self-start"
                  data-testid="duties-sign-up"
                  aria-describedby={titleId}
                  disabled={busy}
                  onClick={() => {
                    if (privacySeen()) void doSignUp(slot)
                    else setPending({ kind: 'privacy', slot })
                  }}
                >
                  {t('duties.club.signUp')}
                </Button>
              ) : null}
              <SlotProblemText problem={problems[slot.id] ?? null} onReload={() => void refresh()} />
            </li>
          )
        })}
      </ul>
      <ConfirmDialog
        open={pending?.kind === 'privacy'}
        title={t('duties.club.privacy.title')}
        text={t('duties.club.privacy.text')}
        confirmLabel={t('duties.club.signUp')}
        confirmTestId="duties-sign-up-confirm"
        testId="duties-privacy"
        busy={busy}
        onClose={() => {
          setPending(null)
        }}
        onConfirm={() => {
          if (pending?.kind !== 'privacy') return
          markPrivacySeen()
          void doSignUp(pending.slot)
        }}
      />
      <ConfirmDialog
        open={pending?.kind === 'withdraw'}
        title={t('duties.club.withdrawConfirm.title')}
        text={pending?.kind === 'withdraw' ? t('duties.club.withdrawConfirm.text', { duty: pending.slot.name }) : ''}
        confirmLabel={t('duties.club.withdraw')}
        confirmTestId="duties-withdraw-confirm"
        destructive
        busy={busy}
        onClose={() => {
          setPending(null)
        }}
        onConfirm={() => {
          if (pending?.kind !== 'withdraw' || !pending.slot.mySignup) return
          const signup = pending.slot.mySignup
          void run(pending.slot, () => withdraw(signup.id, signup.updatedAt), t('duties.club.withdrawn'))
        }}
      />
      <ConfirmDialog
        open={pending?.kind === 'swap'}
        title={t('duties.club.swapConfirm.title')}
        text={pending?.kind === 'swap' ? t('duties.club.swapConfirm.text', { duty: pending.slot.name }) : ''}
        confirmLabel={t('duties.club.requestSwap')}
        confirmTestId="duties-request-swap-confirm"
        busy={busy}
        onClose={() => {
          setPending(null)
        }}
        onConfirm={() => {
          if (pending?.kind !== 'swap' || !pending.slot.mySignup) return
          const signup = pending.slot.mySignup
          void run(pending.slot, () => requestSwap(signup.id, signup.updatedAt), t('duties.club.swapSent'))
        }}
      />
      <ConfirmDialog
        open={pending?.kind === 'decline'}
        title={t('duties.club.declineConfirm.title')}
        text={pending?.kind === 'decline' ? t('duties.club.declineConfirm.text', { duty: pending.slot.name }) : ''}
        confirmLabel={t('duties.club.decline')}
        confirmTestId="duties-decline-confirm"
        busy={busy}
        onClose={() => {
          setPending(null)
        }}
        onConfirm={() => {
          if (pending?.kind !== 'decline' || !pending.slot.mySignup) return
          const signup = pending.slot.mySignup
          void run(pending.slot, () => declineAssignment(signup.id, signup.updatedAt), t('duties.club.declined'))
        }}
      />
      <ConfirmDialog
        open={pending?.kind === 'takeOver'}
        title={t('duties.club.takeOverConfirm.title')}
        text={pending?.kind === 'takeOver' ? t('duties.club.takeOverConfirm.text', { duty: pending.slot.name }) : ''}
        confirmLabel={t('duties.club.takeOver')}
        confirmTestId="duties-take-over-confirm"
        busy={busy}
        onClose={() => {
          setPending(null)
        }}
        onConfirm={() => {
          if (pending?.kind !== 'takeOver' || !pending.slot.takeOver) return
          const request = pending.slot.takeOver
          void run(pending.slot, () => takeOver(request.signupId, request.updatedAt), t('duties.club.tookOver'))
        }}
      />
    </section>
  )
}
