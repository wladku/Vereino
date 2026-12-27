'use client'
// `/club/duties` (volunteer duty spec M-D2, REQ-VD10, J-VD03; phase 2, #1127): "My duties" — the caller's own duties
// that have not ended, each linking to its session — and "Looking for volunteers" — the open slots of the next 30 days
// the caller may take, with one-tap **Sign me up** (the first time in this browser after the who-sees-what text,
// Q-VD04) and **Show more**. Staff get a link to the unfilled view (phase 3, #1128), a coordinator to the section
// templates and the fairness view (phase 4, #1129). An assignment waiting for the caller's answer shows its deadline with
// **Accept** and **Decline** (REQ-VD14). The page checks `duties.use` and the club switch before its first duties read; with duties off it says so
// and reads nothing else. Phone first.
import * as React from 'react'
import Link from 'next/link'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@open-mercato/ui/primitives/button'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { calendarDateInZone } from '@vereino/core'
import { FEATURE_CHECK_RETRIES, MemberSkeleton, StatusTag, formatDayHeading, formatTimeRange } from '@vereino/ui'
import {
  DUTIES_COORDINATE_FEATURE,
  DUTIES_FAIRNESS_HREF,
  DUTIES_FEATURE_QUERY_KEY,
  DUTIES_MY_QUERY_KEY,
  DUTIES_MANAGE_FEATURE,
  DUTIES_MY_SUMMARY_QUERY_KEY,
  DUTIES_OPEN_HREF,
  DUTIES_QUERY_KEY,
  DUTIES_STATUS_QUERY_KEY,
  DUTIES_TEMPLATES_HREF,
  DUTIES_USE_FEATURE,
  acceptAssignment,
  declineAssignment,
  dutiesEnabled,
  fetchMyDuties,
  holdsFeature,
  markPrivacySeen,
  privacySeen,
  sessionDutiesHref,
  signUp,
  type MyDuty,
  type OpenDuty,
  type WriteOutcome,
} from '../duties-client'
import {
  AssignmentWaiting,
  CARD_CLASS,
  ConfirmDialog,
  SlotProblemText,
  problemOf,
  type SlotProblem,
} from '../slot-parts'
import { DutiesClubFrame } from './DutiesClubFrame'

const PAGE_SIZE = 20

function When({ startsAt, endsAt, timeZone }: { startsAt: string; endsAt: string; timeZone: string }) {
  const locale = useLocale()
  const start = new Date(startsAt)
  return (
    <span className="text-muted-foreground text-sm tabular-nums">
      {formatDayHeading(calendarDateInZone(start, timeZone), locale)} ·{' '}
      {formatTimeRange(start, new Date(endsAt), locale, timeZone)}
    </span>
  )
}

function sessionLabel(entry: { activityName: string | null; placeLabel: string | null }): string {
  return [entry.activityName, entry.placeLabel].filter(Boolean).join(' · ')
}

function Duties({ timeZone }: { timeZone: string }) {
  const t = useT()
  const queryClient = useQueryClient()
  const granted = useQuery({
    queryKey: [DUTIES_FEATURE_QUERY_KEY, DUTIES_USE_FEATURE],
    queryFn: () => holdsFeature(DUTIES_USE_FEATURE),
    retry: FEATURE_CHECK_RETRIES,
  })
  const coordinates = useQuery({
    queryKey: [DUTIES_FEATURE_QUERY_KEY, DUTIES_COORDINATE_FEATURE],
    queryFn: () => holdsFeature(DUTIES_COORDINATE_FEATURE),
    retry: FEATURE_CHECK_RETRIES,
  })
  const manages = useQuery({
    queryKey: [DUTIES_FEATURE_QUERY_KEY, DUTIES_MANAGE_FEATURE],
    queryFn: () => holdsFeature(DUTIES_MANAGE_FEATURE),
    retry: FEATURE_CHECK_RETRIES,
  })
  const enabled = useQuery({
    queryKey: [DUTIES_STATUS_QUERY_KEY],
    queryFn: dutiesEnabled,
    enabled: granted.data === true,
    retry: false,
  })
  const [pageSize, setPageSize] = React.useState(PAGE_SIZE)
  const my = useQuery({
    queryKey: [DUTIES_MY_QUERY_KEY, pageSize],
    queryFn: () => fetchMyDuties(pageSize),
    enabled: granted.data === true && enabled.data === true,
    retry: false,
    placeholderData: (previous) => previous,
  })
  const [pending, setPending] = React.useState<OpenDuty | null>(null)
  const [declining, setDeclining] = React.useState<MyDuty | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [announcement, setAnnouncement] = React.useState('')
  const [problems, setProblems] = React.useState<Record<string, SlotProblem | null>>({})

  if (granted.isLoading || (granted.data === true && enabled.isLoading)) {
    return <MemberSkeleton shape="rows" label={t('duties.club.loading')} />
  }
  if (granted.data !== true || enabled.data !== true) {
    return (
      <p className="text-muted-foreground max-w-prose text-sm" data-testid="duties-page-off">
        {t('duties.my.off')}
      </p>
    )
  }
  if (my.isLoading) return <MemberSkeleton shape="rows" label={t('duties.club.loading')} />
  if (my.isError || !my.data) {
    return (
      <section className={CARD_CLASS} data-testid="duties-my-error">
        <p className="text-sm">{t('duties.club.error')}</p>
        <Button type="button" variant="outline" className="min-h-11 self-start" onClick={() => void my.refetch()}>
          {t('duties.club.retry')}
        </Button>
      </section>
    )
  }
  const { mine, open } = my.data

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: [DUTIES_MY_QUERY_KEY] }),
      queryClient.invalidateQueries({ queryKey: [DUTIES_MY_SUMMARY_QUERY_KEY] }),
      queryClient.invalidateQueries({ queryKey: [DUTIES_QUERY_KEY] }),
    ])

  const doSignUp = async (slot: OpenDuty) => {
    setBusy(true)
    setProblems((current) => ({ ...current, [slot.slotId]: null }))
    try {
      const outcome = await signUp(slot.slotId)
      if (outcome.ok) setAnnouncement(t('duties.my.signedUp', { duty: slot.name }))
      else setProblems((current) => ({ ...current, [slot.slotId]: problemOf(outcome, t) }))
    } finally {
      setBusy(false)
      setPending(null)
      await refresh()
    }
  }

  const answer = async (duty: MyDuty, action: () => Promise<WriteOutcome>, success: string) => {
    setBusy(true)
    setProblems((current) => ({ ...current, [duty.signupId]: null }))
    try {
      const outcome = await action()
      if (outcome.ok) setAnnouncement(success)
      else setProblems((current) => ({ ...current, [duty.signupId]: problemOf(outcome, t) }))
    } finally {
      setBusy(false)
      setDeclining(null)
      await refresh()
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">{t('duties.my.title')}</h1>
        <div className="flex flex-wrap items-center gap-x-4">
          {manages.data === true ? (
            <Link
              href={DUTIES_OPEN_HREF}
              className="text-primary inline-flex min-h-11 items-center underline underline-offset-2"
              data-testid="duties-open-link"
            >
              {t('duties.open.title')}
            </Link>
          ) : null}
          {coordinates.data === true ? (
            <Link
              href={DUTIES_TEMPLATES_HREF}
              className="text-primary inline-flex min-h-11 items-center underline underline-offset-2"
              data-testid="duties-templates-link"
            >
              {t('duties.templates.title')}
            </Link>
          ) : null}
          {coordinates.data === true ? (
            <Link
              href={DUTIES_FAIRNESS_HREF}
              className="text-primary inline-flex min-h-11 items-center underline underline-offset-2"
              data-testid="duties-fairness-link"
            >
              {t('duties.fairness.title')}
            </Link>
          ) : null}
        </div>
      </div>
      <p className="sr-only" aria-live="polite" data-testid="duties-my-live">
        {announcement}
      </p>
      <section aria-labelledby="duties-mine-title" className="flex flex-col gap-2" data-testid="duties-mine">
        <h2 id="duties-mine-title" className="text-lg font-semibold">
          {t('duties.my.mine')}
        </h2>
        {mine.length === 0 ? (
          <p className="text-muted-foreground text-sm" data-testid="duties-mine-empty">
            {t('duties.my.mineEmpty')}
          </p>
        ) : (
          <ul className="flex flex-col gap-2" aria-labelledby="duties-mine-title">
            {mine.map((duty) => (
              <MineRow
                key={duty.signupId}
                duty={duty}
                timeZone={timeZone}
                busy={busy}
                problem={problems[duty.signupId] ?? null}
                onAccept={() =>
                  void answer(duty, () => acceptAssignment(duty.signupId, duty.updatedAt), t('duties.club.accepted'))
                }
                onDecline={() => {
                  setDeclining(duty)
                }}
                onReload={() => void refresh()}
              />
            ))}
          </ul>
        )}
      </section>
      <section aria-labelledby="duties-open-title" className="flex flex-col gap-2" data-testid="duties-open">
        <h2 id="duties-open-title" className="text-lg font-semibold">
          {t('duties.my.open', { count: open.total })}
        </h2>
        {open.items.length === 0 ? (
          <p className="text-muted-foreground text-sm" data-testid="duties-open-empty">
            {t('duties.my.openEmpty')}
          </p>
        ) : (
          <ul className="flex flex-col gap-2" aria-labelledby="duties-open-title">
            {open.items.map((slot) => {
              const titleId = `duties-open-${slot.slotId}`
              return (
                <li
                  key={slot.slotId}
                  className={CARD_CLASS}
                  data-testid="duties-open-slot"
                  data-slot-id={slot.slotId}
                  aria-labelledby={titleId}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span id={titleId} className="font-medium">
                      {slot.name}
                    </span>
                    <StatusTag status="success">
                      {t('duties.club.state.free', { free: slot.free, capacity: slot.capacity })}
                    </StatusTag>
                  </div>
                  <When startsAt={slot.startsAt} endsAt={slot.endsAt} timeZone={timeZone} />
                  <Link
                    href={sessionDutiesHref(slot.occurrenceId)}
                    className="text-primary inline-flex min-h-11 items-center text-sm underline underline-offset-2"
                  >
                    {sessionLabel(slot) || t('duties.my.session')}
                  </Link>
                  {slot.notes ? <p className="text-sm break-words whitespace-pre-line">{slot.notes}</p> : null}
                  <Button
                    type="button"
                    className="min-h-11 self-start"
                    data-testid="duties-my-sign-up"
                    aria-describedby={titleId}
                    disabled={busy}
                    onClick={() => {
                      if (privacySeen()) void doSignUp(slot)
                      else setPending(slot)
                    }}
                  >
                    {t('duties.club.signUp')}
                  </Button>
                  <SlotProblemText problem={problems[slot.slotId] ?? null} onReload={() => void refresh()} />
                </li>
              )
            })}
          </ul>
        )}
        {open.total > open.items.length ? (
          <Button
            type="button"
            variant="outline"
            className="min-h-11 self-start"
            data-testid="duties-open-more"
            disabled={my.isFetching}
            onClick={() => {
              setPageSize((current) => current + PAGE_SIZE)
            }}
          >
            {t('duties.my.more')}
          </Button>
        ) : null}
      </section>
      <ConfirmDialog
        open={pending !== null}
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
          if (!pending) return
          markPrivacySeen()
          void doSignUp(pending)
        }}
      />
      <ConfirmDialog
        open={declining !== null}
        title={t('duties.club.declineConfirm.title')}
        text={declining ? t('duties.club.declineConfirm.text', { duty: declining.name }) : ''}
        confirmLabel={t('duties.club.decline')}
        confirmTestId="duties-decline-confirm"
        busy={busy}
        onClose={() => {
          setDeclining(null)
        }}
        onConfirm={() => {
          if (!declining) return
          const duty = declining
          void answer(duty, () => declineAssignment(duty.signupId, duty.updatedAt), t('duties.club.declined'))
        }}
      />
    </div>
  )
}

function MineRow({
  duty,
  timeZone,
  busy,
  problem,
  onAccept,
  onDecline,
  onReload,
}: {
  duty: MyDuty
  timeZone: string
  busy: boolean
  problem: SlotProblem | null
  onAccept: () => void
  onDecline: () => void
  onReload: () => void
}) {
  const t = useT()
  const titleId = `duties-mine-${duty.signupId}`
  return (
    <li
      className={CARD_CLASS}
      data-testid="duties-mine-slot"
      data-slot-id={duty.slotId}
      data-status={duty.status}
      aria-labelledby={titleId}
    >
      <span id={titleId} className="font-medium">
        {duty.name}
      </span>
      <When startsAt={duty.startsAt} endsAt={duty.endsAt} timeZone={timeZone} />
      <Link
        href={sessionDutiesHref(duty.occurrenceId)}
        className="text-primary inline-flex min-h-11 items-center text-sm underline underline-offset-2"
      >
        {sessionLabel(duty) || t('duties.my.session')}
      </Link>
      {duty.status === 'proposed' ? (
        <AssignmentWaiting
          expiresAt={duty.expiresAt}
          timeZone={timeZone}
          describedBy={titleId}
          busy={busy}
          onAccept={onAccept}
          onDecline={onDecline}
        />
      ) : duty.status === 'swap_requested' ? (
        <p className="text-sm" data-testid="duties-mine-swap-requested">
          {t('duties.club.swapRequested')}
        </p>
      ) : duty.afterCutoff ? (
        <p className="text-muted-foreground text-sm">{t('duties.my.afterCutoffSwap')}</p>
      ) : null}
      <SlotProblemText problem={problem} onReload={onReload} />
    </li>
  )
}

export function ClubDutiesPage() {
  return <DutiesClubFrame>{(profile) => <Duties timeZone={profile.club.timezone} />}</DutiesClubFrame>
}
