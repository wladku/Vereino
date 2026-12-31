'use client'
// `/club/cover-requests/[id]` (coach substitutions spec J-CS01 steps 3–5, J-CS02, UI rows (candidate) and
// (coordinator); #1581): one cover request on the phone, the page every cover notice links to. The session — activity,
// group, day, time, place — the requesting coach and their note, then what the reader may do:
// - a free coach candidate while it is open: "I'll take it"; a colleague who was faster answers 409 and the page says
//   "Already taken by a colleague"; a request withdrawn, expired or superseded meanwhile names that reason (#1605);
// - a coordinator of the section or an administrator, once a colleague accepted: "Confirm" / "Decline";
// - the requester: the state and "Withdraw request"; the acceptor: the state and, once confirmed, the session link.
// A reader who may no longer read it (taken by another, withdrawn) gets "no longer available". Coach candidates are
// recomputed by the server at every read and write; the page only mirrors the role the read returns.
import * as React from 'react'
import Link from 'next/link'
import { useQueryClient } from '@tanstack/react-query'
import { ErrorMessage } from '@open-mercato/ui/backend/detail'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { Button } from '@open-mercato/ui/primitives/button'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { errorCodeOf } from '@vereino/core'
import { COVER_ACCEPT_ERROR_CODES } from '../../lib/cover-requests'
import { MemberSkeleton, Notice, StatusTag, formatDayHeading, formatTimeRange } from '@vereino/ui'
import { ActivitiesClubFrame } from './ActivitiesClubFrame'
import { errorText } from './club-client'
import {
  COVER_REQUESTS_QUERY_KEY,
  decideCover,
  useCoverRequest,
  type CoverAction,
  type CoverRequestView,
} from './cover-client'

type Translate = ReturnType<typeof useT>

/** The 409 codes of an acceptance refused because the request is no longer open; each shows its own reason (#1605). */
const ENDED_ACCEPT_CODES: ReadonlySet<string> = new Set(
  Object.values(COVER_ACCEPT_ERROR_CODES).filter((code) => code !== 'cover_request_changed'),
)

/** The state line of a request as its reader sees it. */
function stateText(t: Translate, request: CoverRequestView): string {
  const name = request.acceptedByName ?? ''
  if (request.status === 'open') return t('activities.cover.state.open')
  if (request.status === 'accepted') {
    return request.role === 'acceptor'
      ? t('activities.cover.state.youAccepted')
      : t('activities.cover.state.accepted', { name })
  }
  return t(`activities.cover.status.${request.status}`, { name })
}

function CoverRequestDetail({ id, timeZone }: { id: string; timeZone: string }) {
  const t = useT()
  const locale = useLocale()
  const queryClient = useQueryClient()
  const query = useCoverRequest(id)
  const [pending, setPending] = React.useState(false)
  /** The code of an acceptance refused because the request ended, or null. */
  const [endedCode, setEndedCode] = React.useState<string | null>(null)
  const [announcement, setAnnouncement] = React.useState('')

  const back = (
    <Link href="/club" className="text-primary inline-flex min-h-11 items-center text-sm underline">
      {t('activities.cover.page.back')}
    </Link>
  )

  if (query.isLoading) return <MemberSkeleton shape="rows" label={t('activities.cover.page.loading')} />
  if (query.isError || !query.data) {
    return (
      <ErrorMessage
        label={t('activities.cover.errors.load')}
        action={
          <Button type="button" variant="outline" className="min-h-11" onClick={() => void query.refetch()}>
            {t('activities.club.actions.retry')}
          </Button>
        }
      />
    )
  }
  if (endedCode || query.data.status === 'not_found') {
    const taken = endedCode === 'cover_request_taken'
    const testId = taken ? 'club-cover-taken' : endedCode ? 'club-cover-ended' : 'club-cover-gone'
    const text = taken
      ? t('activities.cover.page.taken')
      : endedCode
        ? t(`activities.errors.${endedCode}`)
        : t('activities.cover.page.gone')
    return (
      <>
        {back}
        <Notice data-testid={testId}>
          <p className="max-w-prose">{text}</p>
        </Notice>
        <p className="sr-only" aria-live="polite">
          {announcement}
        </p>
      </>
    )
  }
  const request = query.data.request
  const { occurrence } = request

  const act = async (action: CoverAction, success: string) => {
    setPending(true)
    try {
      await decideCover(request.id, action, request.updatedAt, t('activities.cover.errors.decide'))
      setAnnouncement(success)
      flash(success, 'success')
    } catch (error: unknown) {
      const code = errorCodeOf(error)
      if (action === 'accept' && code && ENDED_ACCEPT_CODES.has(code)) {
        setEndedCode(code)
        setAnnouncement(
          code === 'cover_request_taken' ? t('activities.cover.page.taken') : t(`activities.errors.${code}`),
        )
      } else {
        flash(errorText(error, t('activities.cover.errors.decide')), 'error')
      }
    } finally {
      setPending(false)
      await queryClient.invalidateQueries({ queryKey: [COVER_REQUESTS_QUERY_KEY] })
    }
  }

  const rows: Array<[string, React.ReactNode]> = [
    [t('activities.club.session.date'), formatDayHeading(occurrence.occurrenceDate, locale)],
    [
      t('activities.club.session.time'),
      formatTimeRange(new Date(occurrence.startAt), new Date(occurrence.endAt), locale, timeZone),
    ],
    [t('activities.club.session.group'), [occurrence.groupName, occurrence.sectionName].filter(Boolean).join(' · ')],
    [t('activities.club.session.place'), occurrence.placeName ?? t('activities.common.empty')],
    [t('activities.cover.page.requestedBy'), request.requestedByName ?? t('activities.common.empty')],
  ]
  if (request.note) rows.push([t('activities.cover.page.note'), <span key="note">{request.note}</span>])

  const sessionHref =
    request.role === 'confirmer'
      ? `/club/occurrences/${occurrence.id}?as=coordinator`
      : `/club/occurrences/${occurrence.id}?as=coach`
  const showSessionLink =
    request.role === 'requester' ||
    request.role === 'confirmer' ||
    (request.role === 'acceptor' && request.status === 'confirmed')

  return (
    <>
      {back}
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold" data-testid="club-cover-title">
          {t('activities.cover.page.title', {
            activity: occurrence.activityName ?? t('activities.club.session.untitled'),
          })}
        </h1>
        <div>
          <StatusTag
            status={
              (request.role === 'candidate' && request.status === 'open') ||
              (request.role === 'confirmer' && request.status === 'accepted')
                ? 'warning'
                : 'neutral'
            }
          >
            {t(`activities.cover.status.${request.status}`, { name: request.acceptedByName ?? '' })}
          </StatusTag>
        </div>
      </div>
      <Notice data-testid="club-cover-state" data-status={request.status} data-role={request.role}>
        <p className="max-w-prose">{stateText(t, request)}</p>
      </Notice>
      <section className="bg-card rounded-lg border p-4" aria-label={t('activities.club.session.details')}>
        <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
          {rows.map(([label, value]) => (
            <div key={label} className="flex min-w-0 flex-col gap-1">
              <dt className="text-muted-foreground text-xs">{label}</dt>
              <dd className="text-sm break-words">{value || t('activities.common.empty')}</dd>
            </div>
          ))}
        </dl>
      </section>
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {request.role === 'candidate' && request.status === 'open' ? (
          <Button
            type="button"
            className="min-h-11"
            disabled={pending}
            data-testid="club-cover-accept"
            onClick={() => void act('accept', t('activities.cover.accept.done'))}
          >
            {t('activities.cover.accept.action')}
          </Button>
        ) : null}
        {request.role === 'confirmer' && request.status === 'accepted' ? (
          <>
            <Button
              type="button"
              className="min-h-11"
              disabled={pending}
              data-testid="club-cover-confirm"
              onClick={() => void act('confirm', t('activities.cover.confirm.done'))}
            >
              {t('activities.cover.confirm.action')}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={pending}
              data-testid="club-cover-decline"
              onClick={() => void act('decline', t('activities.cover.decline.done'))}
            >
              {t('activities.cover.decline.action')}
            </Button>
          </>
        ) : null}
        {request.role === 'requester' && (request.status === 'open' || request.status === 'accepted') ? (
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={pending}
            data-testid="club-cover-withdraw"
            onClick={() => void act('withdraw', t('activities.cover.withdraw.done'))}
          >
            {t('activities.cover.withdraw.action')}
          </Button>
        ) : null}
        {showSessionLink ? (
          <Button asChild variant="outline" className="min-h-11">
            <Link href={sessionHref} data-testid="club-cover-session">
              {t('activities.cover.page.openSession')}
            </Link>
          </Button>
        ) : null}
      </div>
      <p className="sr-only" aria-live="polite" data-testid="club-cover-announcement">
        {announcement}
      </p>
    </>
  )
}

export function CoverRequestPage({ id }: { id: string }) {
  return (
    <ActivitiesClubFrame>
      {(profile) => <CoverRequestDetail id={id} timeZone={profile.club.timezone} />}
    </ActivitiesClubFrame>
  )
}
