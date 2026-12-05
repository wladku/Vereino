'use client'
// The staff "Duties" section of `/club/occurrences/[id]` (volunteer duty spec S-D1, REQ-VD02, REQ-VD05, REQ-VD06; phase
// 1, #1126): the session's slots with full volunteer names; **Add a duty** and **Edit** in one sheet (name with a
// counter, from–to on the session's date in the club zone, number of people, group or whole section, notes with a
// counter; refusals at their fields), **Cancel** a slot naming how many volunteers are told, and for a coordinator of
// the section **Release** a volunteer and **Show phones** (read only on that click: it writes the action log); phase 2
// (#1127) adds **From a template**, which adds every duty of a section template in one step. Nothing
// renders without `duties.manage`, while duties are off or for a session the caller does not staff. Phone first.
// Phase 5 (REQ-VD16, #1130): on a part of a club event, the event's coordinator also adds, edits and cancels slots on
// the event as a whole (audience "whole event"), which show on every part's page.
import * as React from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Button } from '@open-mercato/ui/primitives/button'
import { Label } from '@open-mercato/ui/primitives/label'
import { Sheet, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@open-mercato/ui/primitives/sheet'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { calendarDateInZone, zonedInstant } from '@vereino/core'
import { MemberSkeleton, formatClockTime } from '@vereino/ui'
import { SheetContent } from '@/components/ui/dialog'
import {
  CAPACITY_MAX,
  CAPACITY_MIN,
  DUTIES_MANAGE_FEATURE,
  DUTIES_QUERY_KEY,
  NAME_MAX,
  NOTES_MAX,
  cancelSlot,
  createSlot,
  fetchContacts,
  release,
  updateSlot,
  type Audience,
  type Contact,
  type OccurrenceDuties,
  type SlotInput,
  type SlotView,
  type VolunteerView,
  type WriteOutcome,
} from './duties-client'
import {
  CARD_CLASS,
  ConfirmDialog,
  EventSlotLine,
  SlotProblemText,
  SlotStateTag,
  SlotWindow,
  pluralForm,
  problemOf,
  slotState,
  type SlotProblem,
} from './slot-parts'
import { TemplateApplySheet } from './TemplateApplySheet'
import { useClubTimeZone, useSessionDuties } from './use-session-duties'

const FIELD_CLASS =
  'border-input bg-background focus-visible:ring-ring min-h-11 w-full rounded-md border px-3 text-base focus-visible:ring-2 focus-visible:outline-none'

type SheetState = { kind: 'create' } | { kind: 'edit'; slot: SlotView } | null
type Pending = { kind: 'cancel'; slot: SlotView } | { kind: 'release'; slot: SlotView; volunteer: VolunteerView } | null
type ContactsState = { status: 'loading' } | { status: 'error' } | { status: 'ok'; items: Contact[] }

/** `HH:mm` of an instant in the club zone, as a `<input type="time">` value. */
function clockOf(iso: string, timeZone: string): string {
  return formatClockTime(new Date(iso), 'en-GB', timeZone)
}

/** The calendar date after `date` (`YYYY-MM-DD`). */
function nextDate(date: string): string {
  return new Date(Date.parse(`${date}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10)
}

/** The window as instants: both times on the session's club-zone date; an end not after the start is the next day. */
function windowOf(sessionStart: string, from: string, to: string, timeZone: string) {
  const date = calendarDateInZone(new Date(sessionStart), timeZone)
  const startsAt = zonedInstant(date, from, timeZone)
  let endsAt = zonedInstant(date, to, timeZone)
  if (endsAt.getTime() <= startsAt.getTime()) endsAt = zonedInstant(nextDate(date), to, timeZone)
  return { startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() }
}

function phoneHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, '')}`
}

export function SessionDutiesStaff({ occurrenceId }: { occurrenceId: string }) {
  const t = useT()
  const locale = useLocale()
  const queryClient = useQueryClient()
  const timeZone = useClubTimeZone()
  const { gateOpen, view } = useSessionDuties(occurrenceId, DUTIES_MANAGE_FEATURE)
  const [sheet, setSheet] = React.useState<SheetState>(null)
  const [templateSheet, setTemplateSheet] = React.useState(false)
  const [pending, setPending] = React.useState<Pending>(null)
  const [busy, setBusy] = React.useState(false)
  const [announcement, setAnnouncement] = React.useState('')
  const [problems, setProblems] = React.useState<Record<string, SlotProblem | null>>({})
  const [contacts, setContacts] = React.useState<Record<string, ContactsState>>({})

  if (!gateOpen) return null
  if (view.isLoading) return <MemberSkeleton shape="rows" label={t('duties.staff.loading')} />
  if (view.isError) {
    return (
      <section className={CARD_CLASS} data-testid="duties-staff-error">
        <p className="text-sm">{t('duties.club.error')}</p>
        <Button type="button" variant="outline" className="min-h-11 self-start" onClick={() => void view.refetch()}>
          {t('duties.club.retry')}
        </Button>
      </section>
    )
  }
  const data = view.data
  const eventManaged = data?.clubEvent?.canManage === true
  if (!data || (!data.canManage && !eventManaged)) return null
  // A started session refuses a new slot with its coded reason (`duties_slot_closed`), shown in the sheet.
  const sessionOpen =
    (data.canManage && data.session.status === 'planned') || (eventManaged && data.clubEvent?.status === 'planned')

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

  const showPhones = async (slot: SlotView) => {
    setContacts((current) => ({ ...current, [slot.id]: { status: 'loading' } }))
    try {
      const items = await fetchContacts(slot.id)
      setContacts((current) => ({
        ...current,
        [slot.id]: items ? { status: 'ok', items } : { status: 'error' },
      }))
    } catch {
      setContacts((current) => ({ ...current, [slot.id]: { status: 'error' } }))
    }
  }

  const cancelCount = pending?.kind === 'cancel' ? pending.slot.volunteers.length : 0

  return (
    <section aria-labelledby="duties-staff-title" className="flex flex-col gap-3" data-testid="duties-staff">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="duties-staff-title" className="text-lg font-semibold">
          {t('duties.staff.title')}
        </h2>
        {sessionOpen ? (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              data-testid="duties-from-template"
              disabled={busy || !timeZone}
              onClick={() => {
                setTemplateSheet(true)
              }}
            >
              {t('duties.templates.apply.open')}
            </Button>
            <Button
              type="button"
              className="min-h-11"
              data-testid="duties-add-slot"
              disabled={busy || !timeZone}
              onClick={() => {
                setSheet({ kind: 'create' })
              }}
            >
              {t('duties.staff.add')}
            </Button>
          </div>
        ) : null}
      </div>
      <p className="sr-only" aria-live="polite" data-testid="duties-staff-live">
        {announcement}
      </p>
      {data.slots.length === 0 ? (
        <p className="text-muted-foreground text-sm" data-testid="duties-staff-empty">
          {t('duties.staff.empty')}
        </p>
      ) : (
        <ul className="flex flex-col gap-2" aria-labelledby="duties-staff-title">
          {data.slots.map((slot) => {
            const state = slotState(slot)
            const editable = slot.canEdit && (state === 'open' || state === 'full')
            const titleId = `duties-staff-slot-${slot.id}`
            const reveal = contacts[slot.id]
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
                <p className="text-muted-foreground text-sm">
                  {t(`duties.staff.audience.${slot.audience}`)} ·{' '}
                  {t('duties.staff.taken', { taken: slot.taken, capacity: slot.capacity })}
                </p>
                {slot.notes ? <p className="text-sm break-words whitespace-pre-line">{slot.notes}</p> : null}
                {slot.volunteers.length > 0 ? (
                  <ul className="flex flex-col gap-1" aria-label={t('duties.club.volunteers')}>
                    {slot.volunteers.map((volunteer, index) => (
                      <li
                        key={volunteer.signupId ?? `${volunteer.name}-${String(index)}`}
                        className="flex min-h-11 flex-wrap items-center justify-between gap-2 text-sm"
                      >
                        <span>{volunteer.name}</span>
                        {slot.canCoordinate &&
                        (state === 'open' || state === 'full') &&
                        volunteer.signupId &&
                        volunteer.updatedAt ? (
                          <Button
                            type="button"
                            variant="outline"
                            className="min-h-11"
                            data-testid="duties-release"
                            aria-label={t('duties.staff.releaseNamed', { name: volunteer.name })}
                            disabled={busy}
                            onClick={() => {
                              setPending({ kind: 'release', slot, volunteer })
                            }}
                          >
                            {t('duties.staff.release')}
                          </Button>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-muted-foreground text-sm">{t('duties.staff.noVolunteers')}</p>
                )}
                {slot.canCoordinate && slot.volunteers.length > 0 ? (
                  <ContactsBlock state={reveal} onShow={() => void showPhones(slot)} describedBy={titleId} />
                ) : null}
                {editable ? (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11"
                      data-testid="duties-slot-edit"
                      aria-describedby={titleId}
                      disabled={busy || !timeZone}
                      onClick={() => {
                        setSheet({ kind: 'edit', slot })
                      }}
                    >
                      {t('duties.staff.edit')}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11"
                      data-testid="duties-slot-cancel"
                      aria-describedby={titleId}
                      disabled={busy}
                      onClick={() => {
                        setPending({ kind: 'cancel', slot })
                      }}
                    >
                      {t('duties.staff.cancel')}
                    </Button>
                  </div>
                ) : null}
                <SlotProblemText problem={problems[slot.id] ?? null} onReload={() => void refresh()} />
              </li>
            )
          })}
        </ul>
      )}
      <ConfirmDialog
        open={pending?.kind === 'cancel'}
        title={t('duties.staff.cancelConfirm.title')}
        text={t(`duties.staff.cancelConfirm.text.${pluralForm(locale, cancelCount)}`, { count: cancelCount })}
        confirmLabel={t('duties.staff.cancel')}
        confirmTestId="duties-slot-cancel-confirm"
        destructive
        busy={busy}
        onClose={() => {
          setPending(null)
        }}
        onConfirm={() => {
          if (pending?.kind !== 'cancel') return
          const slot = pending.slot
          void run(slot, () => cancelSlot(slot.id, slot.updatedAt), t('duties.staff.cancelled'))
        }}
      />
      <ConfirmDialog
        open={pending?.kind === 'release'}
        title={t('duties.staff.releaseConfirm.title')}
        text={
          pending?.kind === 'release'
            ? t('duties.staff.releaseConfirm.text', { name: pending.volunteer.name, duty: pending.slot.name })
            : ''
        }
        confirmLabel={t('duties.staff.release')}
        confirmTestId="duties-release-confirm"
        destructive
        busy={busy}
        onClose={() => {
          setPending(null)
        }}
        onConfirm={() => {
          if (pending?.kind !== 'release') return
          const { slot, volunteer } = pending
          if (!volunteer.signupId || !volunteer.updatedAt) return
          const signupId = volunteer.signupId
          const updatedAt = volunteer.updatedAt
          void run(slot, () => release(signupId, updatedAt), t('duties.staff.released', { name: volunteer.name }))
        }}
      />
      {templateSheet && timeZone ? (
        <TemplateApplySheet
          occurrenceId={data.session.id}
          sessionStart={data.session.startAt}
          timeZone={timeZone}
          canCoordinate={data.canCoordinate}
          onClose={() => {
            setTemplateSheet(false)
          }}
          onApplied={async (message) => {
            setTemplateSheet(false)
            setAnnouncement(message)
            await refresh()
          }}
        />
      ) : null}
      {sheet && timeZone ? (
        <SlotSheet
          state={sheet}
          data={data}
          timeZone={timeZone}
          onClose={() => {
            setSheet(null)
          }}
          onSaved={async (message) => {
            setSheet(null)
            setAnnouncement(message)
            await refresh()
          }}
          onConflict={() => {
            setSheet(null)
            void refresh()
          }}
        />
      ) : null}
    </section>
  )
}

function ContactsBlock({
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

type FieldKey = 'name' | 'from' | 'to' | 'capacity' | 'audience' | 'notes'
type FieldErrors = Partial<Record<FieldKey, string>>

const API_FIELDS: Record<string, FieldKey> = {
  name: 'name',
  startsAt: 'from',
  endsAt: 'to',
  capacity: 'capacity',
  audience: 'audience',
  notes: 'notes',
}

/** S-D1: the add / edit sheet of one slot. */
function SlotSheet({
  state,
  data,
  timeZone,
  onClose,
  onSaved,
  onConflict,
}: {
  state: NonNullable<SheetState>
  data: OccurrenceDuties
  timeZone: string
  onClose: () => void
  onSaved: (message: string) => Promise<void>
  onConflict: () => void
}) {
  const t = useT()
  const id = React.useId()
  const slot = state.kind === 'edit' ? state.slot : null
  const audiences = sheetAudiences(data, slot)
  const [audience, setAudience] = React.useState<Audience>(slot?.audience ?? audiences[0] ?? 'group')
  // A new slot on the event as a whole is timed on the event's first day, from its planned parts' span; an edited one
  // keeps its own day.
  const base =
    slot?.target === 'event'
      ? { startAt: slot.startsAt, endAt: slot.endsAt }
      : audience === 'event'
        ? eventBase(data)
        : { startAt: data.session.startAt, endAt: data.session.endAt }
  const [name, setName] = React.useState(slot?.name ?? '')
  const [from, setFrom] = React.useState(clockOf(slot?.startsAt ?? base.startAt, timeZone))
  const [to, setTo] = React.useState(clockOf(slot?.endsAt ?? base.endAt, timeZone))
  const [capacity, setCapacity] = React.useState(String(slot?.capacity ?? 1))
  const [notes, setNotes] = React.useState(slot?.notes ?? '')
  const [errors, setErrors] = React.useState<FieldErrors>({})
  const [problem, setProblem] = React.useState<SlotProblem | null>(null)
  const [busy, setBusy] = React.useState(false)

  const validate = (): FieldErrors => {
    const next: FieldErrors = {}
    const trimmed = name.trim()
    if (trimmed.length < 1 || trimmed.length > NAME_MAX)
      next.name = t('duties.staff.form.errors.name', { max: NAME_MAX })
    if (!from) next.from = t('duties.staff.form.errors.time')
    if (!to) next.to = t('duties.staff.form.errors.time')
    const people = Number(capacity)
    if (!Number.isInteger(people) || people < CAPACITY_MIN || people > CAPACITY_MAX) {
      next.capacity = t('duties.staff.form.errors.capacity', { min: CAPACITY_MIN, max: CAPACITY_MAX })
    }
    if (notes.length > NOTES_MAX) next.notes = t('duties.staff.form.errors.notes', { max: NOTES_MAX })
    return next
  }

  const submit = async () => {
    setProblem(null)
    const local = validate()
    setErrors(local)
    if (Object.keys(local).length > 0) return
    const input: SlotInput = {
      name: name.trim(),
      ...windowOf(base.startAt, from, to, timeZone),
      capacity: Number(capacity),
      audience,
      notes: notes.trim() ? notes.trim() : null,
    }
    setBusy(true)
    try {
      const target =
        audience === 'event' && data.clubEvent ? { clubEventId: data.clubEvent.id } : { occurrenceId: data.session.id }
      const outcome = slot ? await updateSlot(slot.id, input, slot.updatedAt) : await createSlot(target, input)
      if (outcome.ok) {
        await onSaved(t(slot ? 'duties.staff.saved' : 'duties.staff.added'))
        return
      }
      const message = outcome.message ?? t('duties.club.writeError')
      if (outcome.code === 'duties_window_invalid') setErrors({ from: message, to: message })
      else if (outcome.code === 'duties_capacity_below_taken') setErrors({ capacity: message })
      else if (outcome.code === 'duties_audience_excludes_volunteer' || outcome.code === 'duties_audience_invalid') {
        setErrors({ audience: message })
      } else if (outcome.code === 'optimistic_lock_conflict') {
        setProblem({ text: t('duties.club.conflict'), reload: true })
      } else if (outcome.status === 400 && outcome.issues.length > 0) {
        const fieldErrors: FieldErrors = {}
        for (const issue of outcome.issues) {
          const head = issue.path?.[0]
          const key = typeof head === 'string' ? (API_FIELDS[head] as FieldKey | undefined) : undefined
          if (key && !fieldErrors[key]) fieldErrors[key] = issue.message ?? message
        }
        setErrors(fieldErrors)
        if (Object.keys(fieldErrors).length === 0) setProblem({ text: message, reload: false })
      } else setProblem({ text: message, reload: false })
    } finally {
      setBusy(false)
    }
  }

  // A window refusal names both times once, under them.
  const sharedWindowError = errors.from !== undefined && errors.from === errors.to ? errors.from : undefined
  const windowErrorId = `${id}-window-error`
  const errorId = (key: FieldKey) =>
    sharedWindowError && (key === 'from' || key === 'to') ? windowErrorId : `${id}-${key}-error`
  const described = (key: FieldKey, hint?: string) =>
    [hint, errors[key] ? errorId(key) : null].filter(Boolean).join(' ') || undefined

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
        closeLabel={t('duties.club.close')}
        data-testid="duties-slot-sheet"
      >
        <SheetHeader>
          <SheetTitle>{t(slot ? 'duties.staff.form.editTitle' : 'duties.staff.form.createTitle')}</SheetTitle>
          <SheetDescription>{t('duties.staff.form.description')}</SheetDescription>
        </SheetHeader>
        <form
          className="flex min-h-0 flex-col gap-3 overflow-y-auto px-4 pb-2"
          noValidate
          onSubmit={(event) => {
            event.preventDefault()
            void submit()
          }}
        >
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${id}-name`}>{t('duties.staff.form.name')}</Label>
            <input
              id={`${id}-name`}
              className={FIELD_CLASS}
              value={name}
              maxLength={NAME_MAX}
              required
              aria-invalid={errors.name ? true : undefined}
              aria-describedby={described('name', `${id}-name-count`)}
              data-testid="duties-slot-name"
              onChange={(event) => {
                setName(event.target.value)
              }}
            />
            <p id={`${id}-name-count`} className="text-muted-foreground text-xs">
              {t('duties.staff.form.count', { count: name.length, max: NAME_MAX })}
            </p>
            <FieldError id={errorId('name')} message={errors.name} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <Label htmlFor={`${id}-from`}>{t('duties.staff.form.from')}</Label>
              <input
                id={`${id}-from`}
                type="time"
                className={FIELD_CLASS}
                value={from}
                required
                aria-invalid={errors.from ? true : undefined}
                aria-describedby={described('from')}
                data-testid="duties-slot-from"
                onChange={(event) => {
                  setFrom(event.target.value)
                }}
              />
              <FieldError id={errorId('from')} message={sharedWindowError ? undefined : errors.from} />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor={`${id}-to`}>{t('duties.staff.form.to')}</Label>
              <input
                id={`${id}-to`}
                type="time"
                className={FIELD_CLASS}
                value={to}
                required
                aria-invalid={errors.to ? true : undefined}
                aria-describedby={described('to')}
                data-testid="duties-slot-to"
                onChange={(event) => {
                  setTo(event.target.value)
                }}
              />
              <FieldError id={errorId('to')} message={sharedWindowError ? undefined : errors.to} />
            </div>
          </div>
          <FieldError id={windowErrorId} message={sharedWindowError} />
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${id}-capacity`}>{t('duties.staff.form.capacity')}</Label>
            <input
              id={`${id}-capacity`}
              type="number"
              inputMode="numeric"
              min={CAPACITY_MIN}
              max={CAPACITY_MAX}
              className={FIELD_CLASS}
              value={capacity}
              required
              aria-invalid={errors.capacity ? true : undefined}
              aria-describedby={described('capacity')}
              data-testid="duties-slot-capacity"
              onChange={(event) => {
                setCapacity(event.target.value)
              }}
            />
            <FieldError id={errorId('capacity')} message={errors.capacity} />
          </div>
          <fieldset
            className="flex flex-col gap-1"
            aria-invalid={errors.audience ? true : undefined}
            aria-describedby={described('audience')}
          >
            <legend className="mb-1 text-sm font-medium">{t('duties.staff.form.audience')}</legend>
            {audiences.map((value) => (
              <label key={value} className="flex min-h-11 items-center gap-2 text-sm">
                <input
                  type="radio"
                  name={`${id}-audience`}
                  className="size-5"
                  value={value}
                  checked={audience === value}
                  data-testid={`duties-slot-audience-${value}`}
                  onChange={() => {
                    // Switching to or from the whole event moves the default times to that target's span.
                    if (!slot && (value === 'event') !== (audience === 'event')) {
                      const next =
                        value === 'event'
                          ? eventBase(data)
                          : { startAt: data.session.startAt, endAt: data.session.endAt }
                      setFrom(clockOf(next.startAt, timeZone))
                      setTo(clockOf(next.endAt, timeZone))
                    }
                    setAudience(value)
                  }}
                />
                {t(`duties.staff.audience.${value}`)}
              </label>
            ))}
            <FieldError id={errorId('audience')} message={errors.audience} />
          </fieldset>
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${id}-notes`}>{t('duties.staff.form.notes')}</Label>
            <textarea
              id={`${id}-notes`}
              className={`${FIELD_CLASS} py-2`}
              rows={3}
              value={notes}
              maxLength={NOTES_MAX}
              aria-invalid={errors.notes ? true : undefined}
              aria-describedby={described('notes', `${id}-notes-count`)}
              data-testid="duties-slot-notes"
              onChange={(event) => {
                setNotes(event.target.value)
              }}
            />
            <p id={`${id}-notes-count`} className="text-muted-foreground text-xs">
              {t('duties.staff.form.count', { count: notes.length, max: NOTES_MAX })}
            </p>
            <FieldError id={errorId('notes')} message={errors.notes} />
          </div>
          <SlotProblemText problem={problem} onReload={onConflict} />
        </form>
        <SheetFooter>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 w-full sm:w-auto"
            disabled={busy}
            onClick={onClose}
          >
            {t('duties.club.back')}
          </Button>
          <Button
            type="button"
            className="min-h-11 w-full sm:w-auto"
            data-testid="duties-slot-save"
            disabled={busy}
            onClick={() => void submit()}
          >
            {t('duties.staff.form.save')}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}

/**
 * The audiences the sheet offers: a session slot keeps `group` or `section` (staff of the session), a slot on the event
 * as a whole stays `event`; a new slot offers what the caller manages — the session's audiences and, for the event's
 * coordinator on a planned event, the whole event.
 */
function sheetAudiences(data: OccurrenceDuties, slot: SlotView | null): Audience[] {
  if (slot) return slot.target === 'event' ? ['event'] : ['group', 'section']
  const options: Audience[] = data.canManage && data.session.status === 'planned' ? ['group', 'section'] : []
  if (data.clubEvent?.canManage && data.clubEvent.status === 'planned') options.push('event')
  return options
}

/** The span of the event's planned parts, or the session's own times while the event has none. */
function eventBase(data: OccurrenceDuties): { startAt: string; endAt: string } {
  return {
    startAt: data.clubEvent?.startAt ?? data.session.startAt,
    endAt: data.clubEvent?.endAt ?? data.session.endAt,
  }
}

function FieldError({ id, message }: { id: string; message: string | undefined }) {
  if (!message) return null
  return (
    <p id={id} className="text-destructive text-sm" role="alert">
      {message}
    </p>
  )
}
