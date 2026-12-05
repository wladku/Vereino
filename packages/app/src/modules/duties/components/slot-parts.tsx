'use client'
// Pieces both "Duties" sections of a session page share (volunteer duty spec M-D1, S-D1; #1126): the slot's state tag
// (open = success with "1 of 2 free", full = neutral, cancelled = destructive, closed = neutral calendar), its window in
// the club zone, the coded refusal shown next to a slot (a version conflict offers a reload), the confirm dialog and
// (phase 4, #1129) an assignment waiting for the caller's answer.
import * as React from 'react'
import { Button } from '@open-mercato/ui/primitives/button'
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@open-mercato/ui/primitives/dialog'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { calendarDateInZone } from '@vereino/core'
import { StatusTag, formatClockTime, formatDayHeading, formatTimeRange } from '@vereino/ui'
import { DialogContent } from '@/components/ui/dialog'
import type { Contact, SlotView, WriteOutcome } from './duties-client'

export const CARD_CLASS = 'bg-card flex flex-col gap-2 rounded-lg border p-3'

export type PluralForm = 'one' | 'few' | 'many' | 'other'

/** The plural form of `count` in `locale`; catalogs carry `.one`, `.few`, `.many` and `.other` keys. */
export function pluralForm(locale: string, count: number): PluralForm {
  const form = new Intl.PluralRules(locale).select(count)
  return form === 'one' || form === 'few' || form === 'many' ? form : 'other'
}

export type SlotState = 'open' | 'full' | 'cancelled' | 'closed'

export function slotState(slot: SlotView): SlotState {
  if (slot.status === 'cancelled') return 'cancelled'
  if (slot.closed) return 'closed'
  return slot.free > 0 ? 'open' : 'full'
}

export function SlotStateTag({ slot }: { slot: SlotView }) {
  const t = useT()
  const state = slotState(slot)
  if (state === 'cancelled') {
    return <StatusTag status="canceled">{t('duties.club.state.cancelled')}</StatusTag>
  }
  if (state === 'closed') return <StatusTag status="closed">{t('duties.club.state.closed')}</StatusTag>
  if (state === 'full') return <StatusTag status="neutral">{t('duties.club.state.full')}</StatusTag>
  return (
    <StatusTag status="success">{t('duties.club.state.free', { free: slot.free, capacity: slot.capacity })}</StatusTag>
  )
}

/** "9:00–13:00" in the club zone; until the zone is known, the browser's own (the session page loads it first). */
export function SlotWindow({ slot, timeZone }: { slot: SlotView; timeZone: string | null }) {
  const locale = useLocale()
  const zone = timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone
  return (
    <span className="text-muted-foreground text-sm tabular-nums">
      {formatTimeRange(new Date(slot.startsAt), new Date(slot.endsAt), locale, zone)}
    </span>
  )
}

/** A refusal next to a slot: the server's translated message, or the reload prompt of a version conflict. */
export type SlotProblem = { text: string; reload: boolean }

export function problemOf(outcome: Extract<WriteOutcome, { ok: false }>, t: (key: string) => string): SlotProblem {
  if (outcome.code === 'optimistic_lock_conflict') return { text: t('duties.club.conflict'), reload: true }
  return { text: outcome.message ?? t('duties.club.writeError'), reload: false }
}

export function SlotProblemText({ problem, onReload }: { problem: SlotProblem | null; onReload: () => void }) {
  const t = useT()
  if (!problem) return null
  return (
    <div className="flex flex-col gap-2" role="alert" data-testid="duties-slot-problem">
      <p className="text-destructive text-sm">{problem.text}</p>
      {problem.reload ? (
        <Button type="button" variant="outline" className="min-h-11 self-start" onClick={onReload}>
          {t('duties.club.reload')}
        </Button>
      ) : null}
    </div>
  )
}

/** A focus-trapped confirmation (the platform dialog with focus return). */
export function ConfirmDialog({
  open,
  title,
  text,
  confirmLabel,
  confirmTestId,
  destructive,
  busy,
  onConfirm,
  onClose,
  testId,
}: {
  open: boolean
  title: string
  text: string
  confirmLabel: string
  confirmTestId: string
  destructive?: boolean
  busy: boolean
  onConfirm: () => void
  onClose: () => void
  testId?: string
}) {
  const t = useT()
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose()
      }}
    >
      <DialogContent closeAriaLabel={t('duties.club.close')} data-testid={testId}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{text}</DialogDescription>
        </DialogHeader>
        <DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
          <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={onClose}>
            {t('duties.club.back')}
          </Button>
          <Button
            type="button"
            variant={destructive ? 'destructive' : 'default'}
            className="min-h-11"
            data-testid={confirmTestId}
            disabled={busy}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** The coordinator's "Show phones" state of one slot (read only on the click: it writes the action log). */
export type ContactsState = { status: 'loading' } | { status: 'error' } | { status: 'ok'; items: Contact[] }

export function phoneHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, '')}`
}

/** **Show phones**, then the volunteers' full names with a call link, or "no consent to share the phone". */
export function ContactsBlock({
  state,
  onShow,
  describedBy,
}: {
  state: ContactsState | undefined
  onShow: () => void
  describedBy: string
}) {
  const t = useT()
  if (!state || state.status === 'error') {
    return (
      <div className="flex flex-col gap-1">
        <Button
          type="button"
          variant="outline"
          className="min-h-11 self-start"
          data-testid="duties-show-phones"
          aria-describedby={describedBy}
          onClick={onShow}
        >
          {t('duties.staff.showPhones')}
        </Button>
        {state?.status === 'error' ? (
          <p className="text-destructive text-sm" role="alert">
            {t('duties.staff.phonesError')}
          </p>
        ) : null}
      </div>
    )
  }
  if (state.status === 'loading') {
    return <p className="text-muted-foreground text-sm">{t('duties.staff.phonesLoading')}</p>
  }
  return (
    <ul
      className="flex flex-col gap-1 rounded-md border p-2"
      data-testid="duties-contacts"
      aria-label={t('duties.staff.phones')}
    >
      {state.items.map((contact) => (
        <li key={contact.personId} className="flex min-h-11 flex-wrap items-center justify-between gap-2 text-sm">
          <span>{contact.fullName}</span>
          {contact.shared && contact.phone ? (
            <a
              href={phoneHref(contact.phone)}
              className="text-primary inline-flex min-h-11 items-center underline underline-offset-2"
              aria-label={t('duties.staff.callNamed', { name: contact.fullName, phone: contact.phone })}
            >
              {t('duties.staff.call')} {contact.phone}
            </a>
          ) : (
            <span className="text-muted-foreground">{t('duties.staff.noPhoneConsent')}</span>
          )}
        </li>
      ))}
    </ul>
  )
}

/**
 * Phase 5 (REQ-VD16): a slot on the club event as a whole says so — it shows on every part's page and takes the people
 * of every part's group.
 */
export function EventSlotLine({ slot, eventName }: { slot: Pick<SlotView, 'target'>; eventName: string | null }) {
  const t = useT()
  if (slot.target !== 'event') return null
  return (
    <p className="text-muted-foreground text-sm" data-testid="duties-slot-event">
      {eventName ? t('duties.club.wholeEventNamed', { name: eventName }) : t('duties.club.wholeEvent')}
    </p>
  )
}

/** "Sat 12 Dec, 10:00" in the club zone (the browser's own until the zone is known). */
export function formatDeadline(iso: string, locale: string, timeZone: string | null): string {
  const zone = timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone
  const at = new Date(iso)
  return `${formatDayHeading(calendarDateInZone(at, zone), locale)}, ${formatClockTime(at, locale, zone)}`
}

/**
 * Phase 4 (REQ-VD14, #1129): an assignment waiting for the caller's answer — staff picked them for the duty, the place is
 * held until the deadline — with **Accept** and **Decline**; past the deadline it only says the time has passed.
 */
export function AssignmentWaiting({
  expiresAt,
  timeZone,
  describedBy,
  busy,
  onAccept,
  onDecline,
}: {
  expiresAt: string | null
  timeZone: string | null
  describedBy: string
  busy: boolean
  onAccept: () => void
  onDecline: () => void
}) {
  const t = useT()
  const locale = useLocale()
  const lapsed = expiresAt !== null && Date.now() >= new Date(expiresAt).getTime()
  return (
    <div className="flex flex-col gap-2" data-testid="duties-assignment-waiting">
      <p className="text-sm">
        {lapsed
          ? t('duties.club.assignmentLapsed')
          : expiresAt
            ? t('duties.club.assignmentWaiting', { time: formatDeadline(expiresAt, locale, timeZone) })
            : t('duties.club.assignmentWaitingNoDeadline')}
      </p>
      {lapsed ? null : (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            className="min-h-11"
            data-testid="duties-accept"
            aria-describedby={describedBy}
            disabled={busy}
            onClick={onAccept}
          >
            {t('duties.club.accept')}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            data-testid="duties-decline"
            aria-describedby={describedBy}
            disabled={busy}
            onClick={onDecline}
          >
            {t('duties.club.decline')}
          </Button>
        </div>
      )}
    </div>
  )
}
