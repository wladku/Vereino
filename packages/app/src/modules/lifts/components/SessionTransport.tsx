'use client'
// The "Transport" section of `/club/occurrences/[id]` for the session's staff (parent lifts spec M-P5, REQ-LF14,
// J-LF05; #923): per direction the cars (driver, seats, pickup time, passengers as "Anna K.", a lift flagged after a
// move, Q-LF09), the present children without a lift and the open requests, and the children who have not answered a
// session that needs a confirmation (#974). No phones. States: hidden (no `lifts.transport.view`, not the caller's
// session, lifts off), loading, empty ("No offers or requests"), all covered (only when someone is present and nobody
// owes an answer), covered so far, nobody confirmed, nobody present, cancelled, error with retry. Directions stack at
// 375 px.
import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@open-mercato/ui/primitives/button'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { FEATURE_CHECK_RETRIES, MemberSkeleton, Notice, StatusTag, useClubVocabularyT } from '@vereino/ui'
import type { Direction } from '../lib/rules'
import { withoutLiftState, type WithoutLiftState } from '../lib/transport'
import {
  TRANSPORT_FEATURE_QUERY_KEY,
  TRANSPORT_QUERY_KEY,
  canViewTransport,
  fetchTransport,
  type Transport,
  type TransportDirection,
} from './lifts-client'

const CARD_CLASS = 'bg-card flex flex-col gap-2 rounded-lg border p-3'

/** The text of the "Without a lift" block when nobody is listed in it (#974). */
const COVERED_TEXT: Record<Exclude<WithoutLiftState, 'missing'>, string> = {
  all_covered: 'lifts.transport.allCovered',
  covered_so_far: 'lifts.transport.coveredSoFar',
  nobody_confirmed: 'lifts.transport.nobodyConfirmed',
  nobody_present: 'lifts.transport.nobodyPresent',
}

function DirectionBlock({
  direction,
  data,
  attendance,
}: {
  direction: Direction
  data: TransportDirection
  attendance: Transport['attendance']
}) {
  const t = useClubVocabularyT(useT(), apiCall)
  const state = withoutLiftState(data.withoutLift.length, attendance.present, attendance.unanswered.length)
  const seats = data.cars.reduce((sum, car) => sum + car.seats, 0)
  const headingId = `lifts-transport-${direction}`
  return (
    <section
      aria-labelledby={headingId}
      className="flex flex-col gap-3"
      data-testid="lifts-transport-direction"
      data-direction={direction}
    >
      <h3 id={headingId} className="flex flex-wrap items-baseline justify-between gap-2 font-semibold">
        <span>{t(`lifts.direction.${direction}`)}</span>
        <span className="text-muted-foreground text-sm font-normal">
          {t('lifts.transport.carsSummary', { cars: data.cars.length, seats })}
        </span>
      </h3>
      {data.cars.length > 0 ? (
        <ul className="flex flex-col gap-2" aria-label={t('lifts.transport.cars')}>
          {data.cars.map((car) => (
            <li key={car.offerId} className={CARD_CLASS} data-testid="lifts-transport-car">
              <p className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">
                  {car.driverKind === 'staff'
                    ? t('lifts.transport.staffDriver', { name: car.driverName })
                    : car.driverName}
                </span>
                <span className="text-muted-foreground text-sm">
                  {t('lifts.transport.seats', { taken: car.seats - car.freeSeats, seats: car.seats })} ·{' '}
                  {car.pickupTime}
                </span>
              </p>
              {car.passengers.length > 0 ? (
                <ul className="flex flex-wrap gap-2" data-testid="lifts-transport-passengers">
                  {car.passengers.map((passenger, index) => (
                    <li key={`${passenger.name}-${String(index)}`} className="flex items-center gap-1 text-sm">
                      {passenger.name}
                      {passenger.needsConfirmation ? (
                        <StatusTag status="warning">{t('lifts.transport.needsConfirmation')}</StatusTag>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-muted-foreground text-sm">{t('lifts.transport.noPassengers')}</p>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex flex-col gap-1" data-testid="lifts-transport-without">
        <h4 className="text-sm font-semibold">
          {t('lifts.transport.withoutLift', { count: data.withoutLift.length })}
        </h4>
        {state === 'missing' ? (
          <p className="text-sm">{data.withoutLift.join(', ')}</p>
        ) : (
          <p className="text-muted-foreground text-sm" data-testid="lifts-transport-covered" data-state={state}>
            {t(COVERED_TEXT[state])}
          </p>
        )}
      </div>
      {data.openRequests.length > 0 ? (
        <div className="flex flex-col gap-1" data-testid="lifts-transport-requests">
          <h4 className="text-sm font-semibold">
            {t('lifts.transport.openRequests', { count: data.openRequests.length })}
          </h4>
          <ul className="flex flex-col gap-1">
            {data.openRequests.map((request) => (
              <li key={request.requestId} className="text-sm">
                {t('lifts.transport.requestLine', {
                  requester: request.requesterName,
                  passengers: request.passengers.join(', '),
                })}
                {request.status === 'proposed' ? ` · ${t('lifts.transport.proposed')}` : ''}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  )
}

export function SessionTransport({ occurrenceId }: { occurrenceId: string }) {
  const t = useClubVocabularyT(useT(), apiCall)
  // A failed feature check (network error, 5xx) is retried and then shows the error state with retry; only a refusal
  // hides the section (#2015).
  const feature = useQuery({
    queryKey: [TRANSPORT_FEATURE_QUERY_KEY],
    queryFn: canViewTransport,
    retry: FEATURE_CHECK_RETRIES,
  })
  const query = useQuery({
    queryKey: [TRANSPORT_QUERY_KEY, occurrenceId],
    queryFn: () => fetchTransport(occurrenceId),
    enabled: feature.data === true,
    retry: false,
  })
  const failed = feature.isError ? feature : feature.data === true && query.isError ? query : null
  if (failed) {
    return (
      <section className={CARD_CLASS} data-testid="lifts-transport-error">
        <p className="text-sm">{t('lifts.transport.error')}</p>
        <Button type="button" variant="outline" className="min-h-11 self-start" onClick={() => void failed.refetch()}>
          {t('lifts.actions.retry')}
        </Button>
      </section>
    )
  }
  if (feature.data !== true) return null
  if (query.isLoading) return <MemberSkeleton shape="rows" label={t('lifts.transport.loading')} />

  const load = query.data
  if (!load || load.status === 'hidden') return null
  const data = load.data
  const empty = (['to', 'from'] as const).every(
    (direction) => data.directions[direction].cars.length === 0 && data.directions[direction].openRequests.length === 0,
  )
  return (
    <section aria-labelledby="lifts-transport-title" className="flex flex-col gap-4" data-testid="lifts-transport">
      <h2 id="lifts-transport-title" className="text-lg font-semibold">
        {t('lifts.transport.title')}
      </h2>
      <p className="text-muted-foreground max-w-prose text-sm">{t('lifts.transport.help')}</p>
      {data.session.cancelled ? (
        <Notice data-testid="lifts-transport-cancelled">
          <p className="max-w-prose">{t('lifts.transport.cancelled')}</p>
        </Notice>
      ) : null}
      {empty ? (
        <p className="text-muted-foreground text-sm" data-testid="lifts-transport-empty">
          {t('lifts.transport.empty')}
        </p>
      ) : null}
      {data.attendance.unanswered.length > 0 ? (
        <div className="flex flex-col gap-1" data-testid="lifts-transport-unanswered">
          <h3 className="text-sm font-semibold">
            {t('lifts.transport.unanswered', { count: data.attendance.unanswered.length })}
          </h3>
          <p className="text-sm">{data.attendance.unanswered.join(', ')}</p>
        </div>
      ) : null}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <DirectionBlock direction="to" data={data.directions.to} attendance={data.attendance} />
        <DirectionBlock direction="from" data={data.directions.from} attendance={data.attendance} />
      </div>
    </section>
  )
}
