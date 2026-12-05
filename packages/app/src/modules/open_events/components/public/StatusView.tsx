'use client'
// `/p/[clubSlug]/entries/status/[token]` — "Your entry" (open tournaments spec P-OE4, DD-OE07, REQ-OE06, BR-OE8;
// #1112), as P-J4 of the section sign-up form: on load the page posts the token in the body (read only, spends nothing)
// and shows the state in words, the event, the category, the team, the number on the waiting list, the reject reason
// and the dates, the fee fixed at acceptance with "to pay" / "paid" (#1113; nothing is paid online); while the entry
// may be withdrawn (before the event starts), "Withdraw entry" with a confirmation step.
// An expired, unknown or foreign link shows "the link no longer works" with "Send me a new link" (an e-mail field; the
// answer is the same for any address). The token is never rendered or logged.
import * as React from 'react'
import Link from 'next/link'
import { Alert, AlertDescription, AlertTitle } from '@open-mercato/ui/primitives/alert'
import { Button } from '@open-mercato/ui/primitives/button'
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@open-mercato/ui/primitives/dialog'
import { Input } from '@open-mercato/ui/primitives/input'
import { Label } from '@open-mercato/ui/primitives/label'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { StatusTag, type StatusTagStatus } from '@vereino/ui'
import { DialogContent } from '@/components/ui/dialog'
import { entryEmailSchema } from '../../data/validators'
import { publicEventPath } from '../../lib/paths'
import { moneyLabel } from '../club/open-events-client'
import {
  PUBLIC_LINK_CLASS,
  PublicOpenEventError,
  PublicOpenEventFrame,
  PublicOpenEventLoading,
  PublicOpenEventNotice,
  tooManyText,
} from './PublicOpenEventFrame'
import {
  formatInstantDate,
  requestNewLink,
  useEntryStatus,
  usePublicClub,
  withdrawEntry,
  type EntryStatus,
  type PublicOpenEventClub,
  type UniformOutcome,
} from './public-client'

const STATE_TONE: Record<string, StatusTagStatus> = {
  new: 'info',
  waiting: 'warning',
  accepted: 'success',
  rejected: 'error',
  withdrawn: 'neutral',
  cancelled: 'canceled',
}

function NewLinkForm({ clubSlug }: { clubSlug: string }) {
  const t = useT()
  const [email, setEmail] = React.useState('')
  const [invalid, setInvalid] = React.useState(false)
  const [pending, setPending] = React.useState(false)
  const [outcome, setOutcome] = React.useState<UniformOutcome | { status: 'network' } | null>(null)
  const submit = async () => {
    if (!entryEmailSchema.safeParse({ email }).success) {
      setInvalid(true)
      return
    }
    setInvalid(false)
    setPending(true)
    try {
      setOutcome(await requestNewLink(clubSlug, email))
    } catch {
      setOutcome({ status: 'network' })
    } finally {
      setPending(false)
    }
  }
  if (outcome?.status === 'sent') {
    return (
      <Alert style="light" status="success" data-testid="open-event-status-new-link-sent">
        <AlertTitle>{t('open_events.public.status.newLink.sentTitle')}</AlertTitle>
        <AlertDescription>{t('open_events.public.status.newLink.sentText')}</AlertDescription>
      </Alert>
    )
  }
  return (
    <form
      className="bg-card flex flex-col gap-3 rounded-lg border p-4"
      noValidate
      data-testid="open-event-status-new-link"
      aria-labelledby="open-event-status-new-link-title"
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
    >
      <h2 id="open-event-status-new-link-title" className="text-lg font-semibold">
        {t('open_events.public.status.newLink.title')}
      </h2>
      <p className="text-muted-foreground max-w-prose text-sm">{t('open_events.public.status.newLink.text')}</p>
      <div className="flex flex-col gap-1">
        <Label htmlFor="open-event-status-new-link-email">{t('open_events.public.signup.fields.email')}</Label>
        <Input
          id="open-event-status-new-link-email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          maxLength={254}
          required
          className="min-h-11"
          value={email}
          data-testid="open-event-status-new-link-email"
          {...(invalid ? { 'aria-invalid': true, 'aria-describedby': 'open-event-status-new-link-error' } : {})}
          onChange={(event) => {
            setEmail(event.target.value)
            setInvalid(false)
          }}
        />
        {invalid ? (
          <p id="open-event-status-new-link-error" className="text-destructive text-sm" role="alert">
            {t('open_events.public.signup.errors.field.email')}
          </p>
        ) : null}
      </div>
      {outcome?.status === 'too_many' ? (
        <p className="text-destructive text-sm" role="alert">
          {tooManyText(t, outcome.retryAfter)}
        </p>
      ) : null}
      {outcome?.status === 'failed' || outcome?.status === 'network' ? (
        <p className="text-destructive text-sm" role="alert">
          {t('open_events.public.signup.errors.failed')}
        </p>
      ) : null}
      <p>
        <Button type="submit" className="min-h-11" disabled={pending} data-testid="open-event-status-new-link-submit">
          {pending ? t('open_events.public.signup.actions.sending') : t('open_events.public.status.newLink.submit')}
        </Button>
      </p>
    </form>
  )
}

function ExpiredView({ clubSlug, club }: { clubSlug: string; club: PublicOpenEventClub | null }) {
  const t = useT()
  return (
    <PublicOpenEventFrame club={club}>
      <PublicOpenEventNotice
        title={t('open_events.public.status.expired.title')}
        message={t('open_events.public.status.expired.text')}
        testId="open-event-status-expired"
      />
      <NewLinkForm clubSlug={clubSlug} />
    </PublicOpenEventFrame>
  )
}

function Details({ view }: { view: EntryStatus }) {
  const t = useT()
  const locale = useLocale()
  const rows: Array<[string, string, React.ReactNode]> = [
    [
      'event',
      t('open_events.public.status.event'),
      view.eventSlug ? (
        <Link href={publicEventPath(view.club.slug, view.eventSlug)} className={PUBLIC_LINK_CLASS}>
          {view.eventName}
        </Link>
      ) : (
        view.eventName
      ),
    ],
    ['category', t('open_events.public.status.category'), view.categoryName],
  ]
  if (view.teamName) rows.push(['team', t('open_events.public.status.team'), view.teamName])
  if (view.waitingNumber !== null) {
    rows.push(['waiting', t('open_events.public.status.waitingNumber'), String(view.waitingNumber)])
  }
  if (view.confirmedAt) {
    rows.push(['confirmed', t('open_events.public.status.confirmedAt'), formatInstantDate(view.confirmedAt, locale)])
  }
  if (view.decidedAt) {
    rows.push(['decided', t('open_events.public.status.decidedAt'), formatInstantDate(view.decidedAt, locale)])
  }
  if (view.closedAt && view.closedAt !== view.decidedAt) {
    rows.push(['closed', t('open_events.public.status.closedAt'), formatInstantDate(view.closedAt, locale)])
  }
  if (view.decisionReason) rows.push(['reason', t('open_events.public.status.reason'), view.decisionReason])
  if (view.fee) {
    rows.push([
      'fee',
      t('open_events.public.status.fee'),
      t(`open_events.public.status.feeState.${view.fee.state}`, {
        amount: moneyLabel(view.fee.amount, view.fee.currency, locale),
      }),
    ])
  }
  return (
    <dl
      className="bg-card grid grid-cols-1 gap-x-4 gap-y-2 rounded-lg border p-4 text-sm sm:grid-cols-3"
      data-testid="open-event-status-details"
    >
      {rows.map(([key, label, value]) => (
        <React.Fragment key={key}>
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="break-words whitespace-pre-line sm:col-span-2" data-testid={`open-event-status-${key}`}>
            {value}
          </dd>
        </React.Fragment>
      ))}
    </dl>
  )
}

type WithdrawProblem =
  { kind: 'conflict'; message: string | null } | { kind: 'tooMany'; retryAfter: number | null } | { kind: 'failed' }

export function StatusView({ clubSlug, token }: { clubSlug: string; token: string }) {
  const t = useT()
  const query = useEntryStatus(clubSlug, token)
  const load = query.data
  const club = usePublicClub(clubSlug)
  const [open, setOpen] = React.useState(false)
  const [pending, setPending] = React.useState(false)
  const [problem, setProblem] = React.useState<WithdrawProblem | null>(null)
  const [withdrawn, setWithdrawn] = React.useState(false)
  const frameClub = club.data ?? null

  if (!load && query.isFetching) {
    return <PublicOpenEventLoading club={frameClub} label={t('open_events.public.status.loading')} />
  }
  if (!load) return <PublicOpenEventError club={frameClub} onRetry={() => void query.refetch()} />
  if (load.status === 'expired') return <ExpiredView clubSlug={clubSlug} club={frameClub} />

  const view = load.view
  const withdraw = async () => {
    setPending(true)
    setProblem(null)
    try {
      const outcome = await withdrawEntry(clubSlug, token)
      if (outcome.status === 'withdrawn') {
        setOpen(false)
        setWithdrawn(true)
        await query.refetch()
      } else if (outcome.status === 'conflict') {
        setOpen(false)
        setProblem({ kind: 'conflict', message: outcome.message })
        await query.refetch()
      } else if (outcome.status === 'expired') {
        setOpen(false)
        await query.refetch()
      } else if (outcome.status === 'too_many') {
        setProblem({ kind: 'tooMany', retryAfter: outcome.retryAfter })
      } else {
        setProblem({ kind: 'failed' })
      }
    } catch {
      setProblem({ kind: 'failed' })
    } finally {
      setPending(false)
    }
  }

  const problemText =
    problem?.kind === 'conflict'
      ? (problem.message ?? t('open_events.public.status.withdraw.conflict'))
      : problem?.kind === 'tooMany'
        ? tooManyText(t, problem.retryAfter)
        : problem
          ? t('open_events.public.signup.errors.failed')
          : null

  return (
    <PublicOpenEventFrame club={frameClub}>
      <section
        className="flex flex-col gap-4"
        aria-labelledby="open-event-status-title"
        data-testid="open-event-status"
        data-state={view.state}
      >
        <h1 id="open-event-status-title" className="text-2xl font-semibold">
          {t('open_events.public.status.title')}
        </h1>
        <div className="flex flex-col gap-2" aria-live="polite">
          <span data-testid="open-event-status-state" data-state={view.state} className="self-start">
            <StatusTag status={STATE_TONE[view.state] ?? 'neutral'}>
              {t(`open_events.public.status.state.${view.state}`)}
            </StatusTag>
          </span>
          <p className="max-w-prose">{t(`open_events.public.status.explain.${view.state}`)}</p>
          {withdrawn ? (
            <p className="text-sm" data-testid="open-event-status-withdrawn">
              {t('open_events.public.status.withdraw.done')}
            </p>
          ) : null}
          {problemText && !open ? (
            <p className="text-destructive text-sm" role="alert" data-testid="open-event-status-withdraw-problem">
              {problemText}
            </p>
          ) : null}
        </div>
        <Details view={view} />
        {view.canWithdraw ? (
          <p>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              data-testid="open-event-status-withdraw"
              onClick={() => {
                setProblem(null)
                setOpen(true)
              }}
            >
              {t('open_events.public.status.withdraw.button')}
            </Button>
          </p>
        ) : null}
      </section>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!pending) setOpen(next)
        }}
      >
        <DialogContent
          closeAriaLabel={t('open_events.public.status.withdraw.cancel')}
          data-testid="open-event-status-withdraw-dialog"
        >
          <DialogHeader>
            <DialogTitle>{t('open_events.public.status.withdraw.title')}</DialogTitle>
            <DialogDescription>
              {t('open_events.public.status.withdraw.text', { event: view.eventName, category: view.categoryName })}
            </DialogDescription>
          </DialogHeader>
          {problemText ? (
            <p className="text-destructive text-sm" role="alert">
              {problemText}
            </p>
          ) : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={pending}
              onClick={() => {
                setOpen(false)
              }}
            >
              {t('open_events.public.status.withdraw.cancel')}
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="min-h-11"
              disabled={pending}
              data-testid="open-event-status-withdraw-confirm"
              onClick={() => void withdraw()}
            >
              {pending
                ? t('open_events.public.status.withdraw.pending')
                : t('open_events.public.status.withdraw.confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PublicOpenEventFrame>
  )
}
