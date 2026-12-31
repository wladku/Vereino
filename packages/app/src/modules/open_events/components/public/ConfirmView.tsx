'use client'
// `/p/[clubSlug]/entries/confirm/[token]` — "Confirm your entry" (open tournaments spec P-OE3, DD-OE07, REQ-OE05;
// #1112): the link from the confirmation e-mail, as P-J3 of the section sign-up form. Opening the page spends nothing
// (mail scanners open links): the entrant presses "Confirm my entry", which posts the token in the body. Results:
// confirmed (the entry reached the organiser; on a full category, the number on the waiting list), already confirmed
// (410 used: the status link is in the e-mail), the link expired (410: sign up again), sign-up closed in the meantime
// (410 `signup_closed_confirm`). The token is never rendered or logged.
import * as React from 'react'
import Link from 'next/link'
import { ErrorMessage } from '@open-mercato/ui/backend/detail'
import { Alert, AlertDescription, AlertTitle } from '@open-mercato/ui/primitives/alert'
import { Button } from '@open-mercato/ui/primitives/button'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { PUBLIC_LINK_CLASS, PublicOpenEventFrame, tooManyText } from './PublicOpenEventFrame'
import { confirmEntry, usePublicClub, type ConfirmOutcome } from './public-client'

type State = { status: 'idle' } | { status: 'pending' } | ConfirmOutcome | { status: 'network' }

const clubHref = (clubSlug: string): string => `/p/${encodeURIComponent(clubSlug)}`

export function ConfirmView({ clubSlug, token }: { clubSlug: string; token: string }) {
  const t = useT()
  const club = usePublicClub(clubSlug)
  const [state, setState] = React.useState<State>(() => (token ? { status: 'idle' } : { status: 'expired' }))

  const confirm = async () => {
    setState({ status: 'pending' })
    try {
      setState(await confirmEntry(clubSlug, token))
    } catch {
      setState({ status: 'network' })
    }
  }

  const clubLink = (
    <p>
      <Link href={clubHref(clubSlug)} className={PUBLIC_LINK_CLASS} data-testid="open-event-confirm-club-link">
        {t('open_events.public.confirm.clubPage')}
      </Link>
    </p>
  )

  let body: React.ReactNode
  if (state.status === 'idle' || state.status === 'pending') {
    body = (
      <>
        <p className="text-muted-foreground max-w-prose">{t('open_events.public.confirm.intro')}</p>
        <p>
          <Button
            type="button"
            className="min-h-11"
            disabled={state.status === 'pending'}
            data-testid="open-event-confirm-button"
            onClick={() => void confirm()}
          >
            {state.status === 'pending'
              ? t('open_events.public.confirm.confirming')
              : t('open_events.public.confirm.button')}
          </Button>
        </p>
      </>
    )
  } else if (state.status === 'confirmed') {
    body = (
      <div className="flex flex-col gap-4" data-testid="open-event-confirm-done" data-state={state.state}>
        <Alert style="light" status="success">
          <AlertTitle>{t('open_events.public.confirm.confirmed.title')}</AlertTitle>
          <AlertDescription>{t('open_events.public.confirm.confirmed.text')}</AlertDescription>
        </Alert>
        {state.state === 'waiting' ? (
          <p
            className="font-medium"
            data-testid="open-event-confirm-waiting-number"
            data-number={state.waitingNumber ?? undefined}
          >
            {state.waitingNumber !== null
              ? t('open_events.public.confirm.waiting', { number: state.waitingNumber })
              : t('open_events.public.confirm.waitingNoNumber')}
          </p>
        ) : null}
        <p className="text-muted-foreground max-w-prose text-sm">{t('open_events.public.confirm.statusLink')}</p>
        {clubLink}
      </div>
    )
  } else if (state.status === 'used') {
    body = (
      <>
        <Alert style="light" status="information" data-testid="open-event-confirm-used">
          <AlertTitle>{t('open_events.public.confirm.used.title')}</AlertTitle>
          <AlertDescription>{t('open_events.public.confirm.used.text')}</AlertDescription>
        </Alert>
        {clubLink}
      </>
    )
  } else if (state.status === 'expired') {
    body = (
      <>
        <Alert style="lighter" status="information" data-testid="open-event-confirm-expired">
          <AlertTitle>{t('open_events.public.confirm.expired.title')}</AlertTitle>
          <AlertDescription>{t('open_events.public.confirm.expired.text')}</AlertDescription>
        </Alert>
        {clubLink}
      </>
    )
  } else if (state.status === 'unavailable') {
    body = (
      <>
        <Alert style="light" status="error" data-testid="open-event-confirm-unavailable">
          <AlertTitle>{t('open_events.public.confirm.unavailable.title')}</AlertTitle>
          <AlertDescription>{t('open_events.public.confirm.unavailable.text')}</AlertDescription>
        </Alert>
        {clubLink}
      </>
    )
  } else if (state.status === 'closed') {
    body = (
      <>
        <Alert style="lighter" status="information" data-testid="open-event-confirm-closed">
          <AlertTitle>{t('open_events.public.confirm.closed.title')}</AlertTitle>
          <AlertDescription>{t('open_events.public.confirm.closed.text')}</AlertDescription>
        </Alert>
        {clubLink}
      </>
    )
  } else {
    body = (
      <div className="flex flex-col gap-3" data-testid="open-event-confirm-error">
        <ErrorMessage
          label={
            state.status === 'too_many'
              ? tooManyText(t, state.retryAfter)
              : state.status === 'network'
                ? t('open_events.public.signup.errors.network')
                : t('open_events.public.signup.errors.failed')
          }
          action={
            <Button type="button" variant="outline" className="min-h-11" onClick={() => void confirm()}>
              {t('open_events.public.signup.actions.retry')}
            </Button>
          }
        />
      </div>
    )
  }

  return (
    <PublicOpenEventFrame club={club.data ?? null}>
      <section
        className="flex flex-col gap-4"
        aria-labelledby="open-event-confirm-title"
        aria-busy={state.status === 'pending'}
      >
        <h1 id="open-event-confirm-title" className="text-2xl font-semibold">
          {t('open_events.public.confirm.title')}
        </h1>
        <div aria-live="polite" className="flex flex-col gap-4">
          {body}
        </div>
      </section>
    </PublicOpenEventFrame>
  )
}
