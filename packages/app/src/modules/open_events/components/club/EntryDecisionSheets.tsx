'use client'
// The decision sheets of an entry (open tournaments spec M-OE3, REQ-OE07, REQ-OE08, BR-OE4, BR-OE8, DD-OE08; #1112):
// - Accept: the category with its places "x / places", the claimed tier and partner club; when the category is full
//   (or the API answers 409 `category_full`, someone took the last place meanwhile) the sheet asks to confirm
//   "accept beyond places" and resends with `overLimit`;
// - Reject: the reason (required, at most 500 characters), which the entrant reads in the e-mail and on the status page;
// - Withdraw for the entrant: a confirmation.
// All send the `updatedAt` the page was read with. A 409 (changed by someone else, decided meanwhile) and a 404 close
// the sheet and hand the outcome to the page, which offers the reload; a refused input stays in the sheet.
import * as React from 'react'
import { Alert, AlertDescription } from '@open-mercato/ui/primitives/alert'
import { Button } from '@open-mercato/ui/primitives/button'
import { Label } from '@open-mercato/ui/primitives/label'
import { Sheet, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@open-mercato/ui/primitives/sheet'
import { Textarea } from '@open-mercato/ui/primitives/textarea'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { StatusTag } from '@vereino/ui'
import { SheetContent } from '@/components/ui/dialog'
import { ENTRY_LIMITS } from '../../lib/entries'
import { tierLabel } from './EntryParts'
import {
  acceptEntry,
  categoryIsFull,
  placesLabel,
  rejectEntry,
  withdrawEntry,
  type DecisionOutcome,
  type EntryDetail,
} from './entries-client'

export type SheetSide = 'bottom' | 'right'

type SheetProps = {
  entry: EntryDetail
  open: boolean
  side: SheetSide
  onOpenChange: (open: boolean) => void
  /** Every outcome but a refused input, which the sheet shows itself. */
  onOutcome: (outcome: DecisionOutcome) => void
}

const SHEET_CLASS: Record<SheetSide, string> = {
  bottom: 'max-h-dvh rounded-t-xl',
  right: 'w-full sm:max-w-md',
}

const KNOWN_REFUSALS = new Set(['event_cancelled', 'event_started', 'event_ended', 'entry_state_conflict'])

function refusalMessage(t: ReturnType<typeof useT>, code: string | null): string {
  if (code && KNOWN_REFUSALS.has(code)) return t(`open_events.entries.errors.${code}`)
  return t('open_events.entries.errors.decision')
}

/** Runs a decision; answers the outcome for the page, or the problem the sheet shows. */
function useDecision(onOutcome: (outcome: DecisionOutcome) => void) {
  const t = useT()
  const [problem, setProblem] = React.useState<string | null>(null)
  const [pending, setPending] = React.useState(false)
  const run = async (call: () => Promise<DecisionOutcome>): Promise<DecisionOutcome | null> => {
    if (pending) return null
    setPending(true)
    setProblem(null)
    const outcome = await call()
    setPending(false)
    if (outcome.status === 'invalid') {
      setProblem(refusalMessage(t, outcome.code))
      return null
    }
    if (outcome.status === 'error') {
      setProblem(t('open_events.entries.errors.decision'))
      return null
    }
    if (outcome.status === 'full') return outcome
    onOutcome(outcome)
    return outcome
  }
  return { problem, setProblem, pending, run }
}

function Footer({
  pending,
  onCancel,
  children,
}: {
  pending: boolean
  onCancel: () => void
  children: React.ReactNode
}) {
  const t = useT()
  return (
    <SheetFooter>
      <Button
        type="button"
        variant="outline"
        className="min-h-11 w-full sm:w-auto"
        disabled={pending}
        onClick={onCancel}
      >
        {t('open_events.entries.actions.cancel')}
      </Button>
      {children}
    </SheetFooter>
  )
}

export function AcceptSheet({ entry, open, side, onOpenChange, onOutcome }: SheetProps) {
  const t = useT()
  const { problem, pending, run } = useDecision(onOutcome)
  const [full, setFull] = React.useState(categoryIsFull(entry.category))

  const submit = async (overLimit: boolean) => {
    const outcome = await run(() => acceptEntry(entry.id, entry.updatedAt, overLimit))
    if (outcome?.status === 'full') setFull(true)
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!pending) onOpenChange(next)
      }}
    >
      <SheetContent
        side={side}
        className={SHEET_CLASS[side]}
        closeLabel={t('open_events.entries.actions.close')}
        data-testid="open-entry-accept-sheet"
      >
        <SheetHeader>
          <SheetTitle>{t('open_events.entries.accept.title')}</SheetTitle>
          <SheetDescription>{t('open_events.entries.accept.help')}</SheetDescription>
        </SheetHeader>
        <div className="flex min-h-0 flex-col gap-3 overflow-y-auto px-4">
          <dl className="grid grid-cols-1 gap-3 text-sm">
            <div className="flex flex-col gap-0.5">
              <dt className="text-muted-foreground text-xs font-medium">{t('open_events.entries.fields.category')}</dt>
              <dd className="flex flex-wrap items-center gap-2">
                <span className="break-words">{entry.category.name}</span>
                <span className="text-muted-foreground tabular-nums">
                  {t('open_events.entries.accept.places', { places: placesLabel(entry.category) })}
                </span>
                {full ? <StatusTag status="warning">{t('open_events.entries.accept.full')}</StatusTag> : null}
              </dd>
            </div>
            <div className="flex flex-col gap-0.5">
              <dt className="text-muted-foreground text-xs font-medium">{t('open_events.entries.fields.tier')}</dt>
              <dd>
                {entry.partnerClubName
                  ? `${tierLabel(t, entry.feeTierClaim)} · ${entry.partnerClubName}`
                  : tierLabel(t, entry.feeTierClaim)}
              </dd>
            </div>
          </dl>
          {full ? (
            <Alert style="light" status="warning" data-testid="open-entry-accept-full">
              <AlertDescription>{t('open_events.entries.accept.fullText')}</AlertDescription>
            </Alert>
          ) : null}
          {problem ? (
            <Alert style="light" status="error">
              <AlertDescription>{problem}</AlertDescription>
            </Alert>
          ) : null}
        </div>
        <Footer
          pending={pending}
          onCancel={() => {
            onOpenChange(false)
          }}
        >
          {full ? (
            <Button
              type="button"
              className="min-h-11 w-full sm:w-auto"
              disabled={pending}
              data-testid="open-entry-accept-over-limit"
              onClick={() => {
                void submit(true)
              }}
            >
              {pending ? t('open_events.entries.actions.saving') : t('open_events.entries.accept.overLimit')}
            </Button>
          ) : (
            <Button
              type="button"
              className="min-h-11 w-full sm:w-auto"
              disabled={pending}
              data-testid="open-entry-accept-confirm"
              onClick={() => {
                void submit(false)
              }}
            >
              {pending ? t('open_events.entries.actions.saving') : t('open_events.entries.accept.submit')}
            </Button>
          )}
        </Footer>
      </SheetContent>
    </Sheet>
  )
}

export function RejectSheet({ entry, open, side, onOpenChange, onOutcome }: SheetProps) {
  const t = useT()
  const id = React.useId()
  const [reason, setReason] = React.useState('')
  const { problem, setProblem, pending, run } = useDecision(onOutcome)

  const submit = async () => {
    const text = reason.trim()
    if (!text) {
      setProblem(t('open_events.entries.reject.required'))
      return
    }
    await run(() => rejectEntry(entry.id, text, entry.updatedAt))
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!pending) onOpenChange(next)
      }}
    >
      <SheetContent
        side={side}
        className={SHEET_CLASS[side]}
        closeLabel={t('open_events.entries.actions.close')}
        data-testid="open-entry-reject-sheet"
      >
        <SheetHeader>
          <SheetTitle>{t('open_events.entries.reject.title')}</SheetTitle>
          <SheetDescription>{t('open_events.entries.reject.help')}</SheetDescription>
        </SheetHeader>
        <div className="flex min-h-0 flex-col gap-2 overflow-y-auto px-4">
          <Label htmlFor={`${id}-reason`}>{t('open_events.entries.reject.reason')}</Label>
          <Textarea
            id={`${id}-reason`}
            name="reason"
            value={reason}
            maxLength={ENTRY_LIMITS.reason}
            rows={5}
            required
            aria-invalid={problem ? true : undefined}
            aria-describedby={`${id}-count${problem ? ` ${id}-problem` : ''}`}
            onChange={(event) => {
              setReason(event.target.value)
              setProblem(null)
            }}
            data-testid="open-entry-reject-reason"
          />
          <p id={`${id}-count`} className="text-muted-foreground text-xs tabular-nums">
            {t('open_events.entries.reject.count', { count: reason.length, max: ENTRY_LIMITS.reason })}
          </p>
          {problem ? (
            <Alert style="light" status="error" id={`${id}-problem`}>
              <AlertDescription>{problem}</AlertDescription>
            </Alert>
          ) : null}
        </div>
        <Footer
          pending={pending}
          onCancel={() => {
            onOpenChange(false)
          }}
        >
          <Button
            type="button"
            variant="destructive"
            className="min-h-11 w-full sm:w-auto"
            disabled={pending}
            data-testid="open-entry-reject-confirm"
            onClick={() => {
              void submit()
            }}
          >
            {pending ? t('open_events.entries.actions.saving') : t('open_events.entries.reject.submit')}
          </Button>
        </Footer>
      </SheetContent>
    </Sheet>
  )
}

export function WithdrawSheet({ entry, open, side, onOpenChange, onOutcome }: SheetProps) {
  const t = useT()
  const { problem, pending, run } = useDecision(onOutcome)
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!pending) onOpenChange(next)
      }}
    >
      <SheetContent
        side={side}
        className={SHEET_CLASS[side]}
        closeLabel={t('open_events.entries.actions.close')}
        data-testid="open-entry-withdraw-sheet"
      >
        <SheetHeader>
          <SheetTitle>{t('open_events.entries.withdraw.title')}</SheetTitle>
          <SheetDescription>{t('open_events.entries.withdraw.help')}</SheetDescription>
        </SheetHeader>
        {problem ? (
          <div className="px-4">
            <Alert style="light" status="error">
              <AlertDescription>{problem}</AlertDescription>
            </Alert>
          </div>
        ) : null}
        <Footer
          pending={pending}
          onCancel={() => {
            onOpenChange(false)
          }}
        >
          <Button
            type="button"
            variant="destructive"
            className="min-h-11 w-full sm:w-auto"
            disabled={pending}
            data-testid="open-entry-withdraw-confirm"
            onClick={() => {
              void run(() => withdrawEntry(entry.id, entry.updatedAt))
            }}
          >
            {pending ? t('open_events.entries.actions.saving') : t('open_events.entries.withdraw.submit')}
          </Button>
        </Footer>
      </SheetContent>
    </Sheet>
  )
}
