'use client'
// `/backend/facilities/rentals/series/create` — "New season rental" (season rentals spec REQ-SR01, REQ-SR02, J-SR01,
// the create row of *UI and Interaction Contracts*; #1243): the place, the renter (found in the register or typed in),
// the category, the weekdays as toggle chips, every n-th week, the start time, the units, the first and last date and
// the dates to leave out, the contact and how the rental was taken. "Check dates" asks the series quote: every date
// with its result, the summary first (announced through `aria-live`), each issue as text. "Save season" stays disabled
// until the dates are checked and every date that cannot be booked is skipped; any change clears the check. A 409 on
// save checks again and keeps the input. `?fromRental=<id>` prefills the form from a one-off request (Q-SR04). The
// collapsed "Invoice details" section (REQ-SR06) carries the renter's billing details, which every date copies; picking a
// registered renter fills an untouched, empty section from their latest rental with billing details. It does not
// change the dates, so editing it keeps the check. The facility attendant, who may enter a series of their places
// here (the D-029 exception of the spec, #1313), sees no invoice section: billing details are the administrator's.
// Required fields (#1331, the reference form of the rule): each shows `*` and `aria-required`, and the form says once
// what the star means. "Check dates" with a missing or wrong field lists the problems at the top (links to the fields),
// marks each field (`aria-invalid`, red border, the message under it through `aria-describedby`) and moves the focus to
// the first one; the marks follow the typing. A 422 that names a field of the pattern shows at that field as well.
import * as React from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useQueryClient } from '@tanstack/react-query'
import { LookupSelect, type LookupSelectItem } from '@open-mercato/ui/backend/inputs'
import { fetchCrudList } from '@open-mercato/ui/backend/utils/crud'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { useConfirmDialog } from '@open-mercato/ui/backend/confirm-dialog'
import { Button } from '@open-mercato/ui/primitives/button'
import { Checkbox } from '@open-mercato/ui/primitives/checkbox'
import { Input } from '@open-mercato/ui/primitives/input'
import { Label } from '@open-mercato/ui/primitives/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@open-mercato/ui/primitives/select'
import { Textarea } from '@open-mercato/ui/primitives/textarea'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { errorCodeOf } from '@vereino/core'
import {
  ErrorSummary,
  FIELD_GROUP_ATTRIBUTE,
  FieldErrorMessage,
  RequiredMark,
  RequiredNote,
  StatusTag,
  fieldErrorId,
  fieldProblemProps,
  focusField,
  focusFirstProblem,
  problemOf,
  withServerProblem,
  type FieldProblem,
} from '@vereino/ui'
import { RENTER_CATEGORIES } from '../lib/rates'
import { MAX_RENTAL_UNITS, MIN_RENTAL_UNITS, STAFF_REQUESTED_VIA, type RenterType } from '../lib/rentals'
import { isoWeekdayOf, SERIES_MAX_INTERVAL } from '../lib/rental-series'
import { formatCalendarDate, formatMoney, formatRentalSlot } from '../lib/display-format'
import { codedMessage, errorMessage, textOrNull, usePlaceOptions } from './facilities-client'
import { conflictLabel, clubDateOf, clubTimeOf, RENTALS_API, useRentalTimeZone, type RentalRow } from './rentals-client'
import { renterKey, searchRenters, type RenterOption } from './slot/slot-client'
import { BillingFields } from './BillingFields'
import {
  BILLING_FIELDS,
  EMPTY_BILLING_DRAFT,
  billingBody,
  billingDraftEmpty,
  billingDraftOf,
  renterBillingPrefill,
  useBillingAccess,
  type BillingField,
} from './billing-client'
import {
  SERIES_KEY,
  createSeries,
  quoteSeries,
  seriesConflictDates,
  seriesHref,
  type SeriesQuote,
} from './rental-series-client'

const UNIT_CHOICES = Array.from(
  { length: MAX_RENTAL_UNITS - MIN_RENTAL_UNITS + 1 },
  (_, index) => MIN_RENTAL_UNITS + index,
)
const INTERVALS = Array.from({ length: SERIES_MAX_INTERVAL }, (_, index) => index + 1)
const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7]

type StaffVia = (typeof STAFF_REQUESTED_VIA)[number]

/** The fields of the form that can carry a problem, in the order they appear. */
type ProblemField = 'place' | 'renter' | 'category' | 'weekdays' | 'time' | 'from' | 'to' | 'exdate'

/** The field of the form a 422 of the series routes names (`field` of the error body). */
const SERVER_FIELDS: Record<string, ProblemField> = {
  placeId: 'place',
  renterId: 'renter',
  renterDisplayName: 'renter',
  renterCategory: 'category',
  weekdays: 'weekdays',
  startTime: 'time',
  startsOn: 'from',
  endsOn: 'to',
  exdates: 'exdate',
}

type FormState = {
  placeId: string
  registered: boolean
  renter: RenterOption | null
  renterName: string
  category: string
  weekdays: number[]
  interval: number
  startTime: string
  units: number
  startsOn: string
  endsOn: string
  exdates: string[]
  contactName: string
  contactPhone: string
  contactEmail: string
  purpose: string
  via: StaffVia
  accepted: boolean
  notes: string
}

const EMPTY: FormState = {
  placeId: '',
  registered: true,
  renter: null,
  renterName: '',
  category: '',
  weekdays: [],
  interval: 1,
  startTime: '',
  units: 1,
  startsOn: '',
  endsOn: '',
  exdates: [],
  contactName: '',
  contactPhone: '',
  contactEmail: '',
  purpose: '',
  via: 'phone',
  accepted: false,
  notes: '',
}

/** The form state a one-off rental or request prefills (Q-SR04): its place, renter, weekday, time, units and contact. */
function prefillOf(row: RentalRow, timeZone: string): Partial<FormState> {
  const date = clubDateOf(row.startsAt, timeZone)
  const registered = row.renterType !== 'unregistered' && row.renterId !== null
  return {
    placeId: row.placeId,
    registered,
    renter: registered
      ? {
          renterType: row.renterType,
          renterId: row.renterId,
          displayName: row.renterDisplayName ?? '',
          lastCategory: row.renterCategory,
          lastContact: null,
        }
      : null,
    renterName: registered ? '' : (row.renterDisplayName ?? ''),
    category: row.renterCategory ?? '',
    weekdays: date ? [isoWeekdayOf(date)] : [],
    startTime: clubTimeOf(row.startsAt, timeZone),
    units: row.units,
    startsOn: date,
    contactName: row.contactName ?? '',
    contactPhone: row.contactPhone ?? '',
    contactEmail: row.contactEmail ?? '',
    purpose: row.purpose ?? '',
  }
}

export function RentalSeriesForm() {
  const t = useT()
  const locale = useLocale()
  const ids = React.useId()
  const router = useRouter()
  const searchParams = useSearchParams()
  const queryClient = useQueryClient()
  const timeZone = useRentalTimeZone()
  const places = usePlaceOptions()
  const [form, setForm] = React.useState<FormState>(EMPTY)
  const [dirty, setDirty] = React.useState(false)
  const [exdate, setExdate] = React.useState('')
  const [quote, setQuote] = React.useState<SeriesQuote | null>(null)
  const [skip, setSkip] = React.useState(false)
  const [checking, setChecking] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [problem, setProblem] = React.useState<string | null>(null)
  // A failed check turns the field marks on; from then on they follow the typing (#1331).
  const [attempted, setAttempted] = React.useState(false)
  const [serverProblem, setServerProblem] = React.useState<{ field: ProblemField; message: string } | null>(null)
  const [billing, setBilling] = React.useState(EMPTY_BILLING_DRAFT)
  const [billingErrors, setBillingErrors] = React.useState<Partial<Record<BillingField, string>>>({})
  const billingTouched = React.useRef(false)
  // Billing details are the club administrator's (REQ-SR06): the facility attendant enters a series without them (#1313).
  const billingAccess = useBillingAccess()
  const found = React.useRef(new Map<string, RenterOption>())
  const summaryRef = React.useRef<HTMLHeadingElement>(null)
  const fromRental = searchParams?.get('fromRental') ?? null
  const { confirm, ConfirmDialogElement } = useConfirmDialog()

  // "Make a season series" (Q-SR04): the request's place, renter, weekday, time, units and contact.
  React.useEffect(() => {
    if (!fromRental) return
    let cancelled = false
    void fetchCrudList<RentalRow>(RENTALS_API, { id: fromRental, pageSize: 1 })
      .then((data) => {
        const row = data.items?.[0]
        if (cancelled || !row) return
        setForm((current) => ({ ...current, ...prefillOf(row, timeZone) }))
        // The request's billing details too (Q-SR04, REQ-SR06).
        if (!billingTouched.current) setBilling(billingDraftOf(row))
      })
      .catch(() => {
        if (!cancelled) setProblem(t('facilities.rentalSeries.errors.prefill'))
      })
    return () => {
      cancelled = true
    }
  }, [fromRental, timeZone, t])

  // Leaving with unsaved input asks first.
  React.useEffect(() => {
    if (!dirty) return
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault()
    }
    window.addEventListener('beforeunload', warn)
    return () => {
      window.removeEventListener('beforeunload', warn)
    }
  }, [dirty])

  /** Any change clears the check: the dates must be checked again before saving. */
  const change = (patch: Partial<FormState>) => {
    setForm((current) => ({ ...current, ...patch }))
    setDirty(true)
    setQuote(null)
    setSkip(false)
    setProblem(null)
    setServerProblem(null)
  }

  const renterType: RenterType = form.registered ? (form.renter?.renterType ?? 'institution') : 'unregistered'
  const renterId =
    form.registered && form.renter?.renterType !== 'unregistered' ? (form.renter?.renterId ?? null) : null

  const pattern = () => ({
    placeId: form.placeId,
    renterType,
    ...(renterId ? { renterId } : {}),
    renterCategory: form.category,
    weekdays: form.weekdays,
    interval: form.interval,
    startTime: form.startTime,
    units: form.units,
    startsOn: form.startsOn,
    endsOn: form.endsOn,
    exdates: form.exdates,
  })

  const fieldIds: Record<ProblemField, string> = {
    place: `${ids}-place`,
    renter: form.registered ? `${ids}-renter` : `${ids}-renter-name`,
    category: `${ids}-category`,
    weekdays: `${ids}-weekdays`,
    time: `${ids}-time`,
    from: `${ids}-from`,
    to: `${ids}-to`,
    exdate: `${ids}-exdate`,
  }

  /** What the form itself finds missing or wrong, in the order of the fields. */
  const ownProblems = (): FieldProblem[] => {
    const found: Array<[ProblemField, string | false]> = [
      ['place', !form.placeId && 'place'],
      ['renter', (form.registered ? form.renter === null : form.renterName.trim().length === 0) && 'renter'],
      ['category', !form.category && 'category'],
      ['weekdays', form.weekdays.length === 0 && 'weekdays'],
      ['time', !form.startTime && 'startTime'],
      ['from', !form.startsOn && 'startsOn'],
      ['to', !form.endsOn ? 'endsOn' : Boolean(form.startsOn) && form.endsOn < form.startsOn && 'endsBeforeStart'],
    ]
    return found.flatMap(([field, key]) =>
      key ? [{ fieldId: fieldIds[field], message: t(`facilities.rentalSeries.required.${key}`) }] : [],
    )
  }

  const problems: FieldProblem[] = withServerProblem(
    attempted ? ownProblems() : [],
    serverProblem ? { fieldId: fieldIds[serverProblem.field], message: serverProblem.message } : null,
    Object.values(fieldIds),
  )

  /** The ARIA of a required field: required, and invalid and described by its message when it has a problem. */
  const requiredProps = (field: ProblemField) => ({
    'aria-required': true as const,
    ...fieldProblemProps(problems, fieldIds[field]),
  })

  /** The message under a field. */
  const fieldError = (field: ProblemField) => (
    <FieldErrorMessage
      fieldId={fieldIds[field]}
      message={problemOf(problems, fieldIds[field])}
      data-testid={`facilities-series-${field}-error`}
    />
  )

  /** The red frame of a group without a native invalid style (the renter picker, the weekday chips). */
  const groupFrame = (field: ProblemField) =>
    problemOf(problems, fieldIds[field]) ? 'border-destructive rounded-md border p-2' : ''

  const check = async () => {
    const missing = ownProblems()
    if (missing.length > 0) {
      setAttempted(true)
      setServerProblem(null)
      setProblem(null)
      focusFirstProblem(missing)
      return
    }
    setChecking(true)
    setProblem(null)
    setServerProblem(null)
    try {
      const result = await quoteSeries(pattern(), t('facilities.rentalSeries.errors.check'))
      setQuote(result)
      setSkip(false)
    } catch (error: unknown) {
      setQuote(null)
      const message = codedMessage(error, t) ?? errorMessage(error, t('facilities.rentalSeries.errors.check'))
      if (!showAtField(error, message)) setProblem(message)
    } finally {
      setChecking(false)
    }
  }

  // After each check the summary takes the focus, so a screen reader reads it first.
  React.useEffect(() => {
    if (quote) summaryRef.current?.focus()
  }, [quote])

  /** A coded 422 that names a field of the pattern shows at that field and takes the focus (#1331). */
  function showAtField(error: unknown, message: string): boolean {
    const named = (error as { field?: unknown } | null)?.field
    const field = typeof named === 'string' ? SERVER_FIELDS[named] : undefined
    if (!field || !codedMessage(error, t)) return false
    setServerProblem({ field, message })
    pendingFocus.current = fieldIds[field]
    return true
  }

  // The field a 422 named takes the focus once the request is over: while it runs, the inputs are disabled.
  const pendingFocus = React.useRef<string | null>(null)
  React.useEffect(() => {
    if (checking || saving || !pendingFocus.current) return
    focusField(pendingFocus.current)
    pendingFocus.current = null
  }, [checking, saving, serverProblem])

  const blocked = quote ? quote.dates.filter((date) => date.issues.length > 0) : []
  const canSave = quote !== null && quote.totals.free > 0 && (blocked.length === 0 || skip) && !saving

  const save = async () => {
    if (!quote || !canSave) return
    setSaving(true)
    setProblem(null)
    try {
      const created = await createSeries(
        {
          ...pattern(),
          ...(renterType === 'unregistered'
            ? { renterDisplayName: form.registered ? form.renter?.displayName : form.renterName.trim() }
            : {}),
          skipDates: blocked.map((date) => date.date),
          contactName: textOrNull(form.contactName),
          contactPhone: textOrNull(form.contactPhone),
          contactEmail: textOrNull(form.contactEmail),
          purpose: textOrNull(form.purpose),
          requestedVia: form.via,
          regulationsAccepted: form.accepted,
          notes: textOrNull(form.notes),
          ...(!billingAccess || billingDraftEmpty(billing) ? {} : billingBody(billing)),
        },
        t('facilities.rentalSeries.errors.save'),
      )
      setDirty(false)
      await queryClient.invalidateQueries({ queryKey: [SERIES_KEY] })
      flash(t('facilities.rentalSeries.saved', { count: created.rentalIds.length }), 'success')
      router.push(seriesHref(created.id))
    } catch (error: unknown) {
      if (errorCodeOf(error) === 'rental_series_conflict') {
        // A date was taken since the check: check again with the same input (J-SR01 failure path).
        const dates = seriesConflictDates(error).map((entry) => formatCalendarDate(entry.date, locale))
        await check()
        setProblem(t('facilities.rentalSeries.errors.conflict', { dates: dates.join(', ') }))
      } else if (
        errorCodeOf(error) === 'billing_details_invalid' &&
        BILLING_FIELDS.some((field) => field === (error as { field?: unknown } | null)?.field)
      ) {
        const field = (error as { field: BillingField }).field
        setBillingErrors({ [field]: t(`facilities.billing.errors.${field}`) })
        setProblem(t('facilities.errors.billing_details_invalid'))
      } else {
        const message = codedMessage(error, t) ?? errorMessage(error, t('facilities.rentalSeries.errors.save'))
        if (!showAtField(error, message)) setProblem(message)
      }
    } finally {
      setSaving(false)
    }
  }

  const fetchRenters = React.useCallback(
    async (query: string): Promise<LookupSelectItem[]> => {
      const result = await searchRenters(t, query, form.placeId || null)
      for (const option of result.found) found.current.set(renterKey(option), option)
      return result.items
    },
    [t, form.placeId],
  )

  const chooseRenter = (key: string | null) => {
    const option = key ? (found.current.get(key) ?? null) : null
    const contact = option?.lastContact
    // A registered renter fills an untouched, empty billing section from their latest rental (REQ-SR06).
    if (
      billingAccess &&
      option &&
      option.renterType !== 'unregistered' &&
      option.renterId &&
      billingDraftEmpty(billing)
    ) {
      void renterBillingPrefill(option.renterType, option.renterId)
        .then((details) => {
          if (details && !billingTouched.current) setBilling(billingDraftOf(details))
        })
        .catch(() => undefined)
    }
    change({
      renter: option,
      ...(contact && !form.contactName && contact.name ? { contactName: contact.name } : {}),
      ...(contact && !form.contactPhone && contact.phone ? { contactPhone: contact.phone } : {}),
      ...(contact && !form.contactEmail && contact.email ? { contactEmail: contact.email } : {}),
      ...(!form.category &&
      option?.lastCategory &&
      (RENTER_CATEGORIES as readonly string[]).includes(option.lastCategory)
        ? { category: option.lastCategory }
        : {}),
    })
  }

  const busy = checking || saving
  const renterItem = form.renter ? renterKey(form.renter) : null

  return (
    <div className="flex flex-col gap-6" data-testid="facilities-series-form">
      <h1 className="text-xl font-semibold">{t('facilities.rentalSeries.create.title')}</h1>
      <form
        className="flex flex-col gap-5"
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          void check()
        }}
      >
        <ErrorSummary
          title={t('foundation.forms.problemsTitle')}
          problems={problems}
          data-testid="facilities-series-problems"
        />
        <RequiredNote text={t('foundation.forms.requiredNote')} />
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${ids}-place`}>
              {t('facilities.fields.place')}
              <RequiredMark />
            </Label>
            <Select
              value={form.placeId}
              disabled={busy}
              onValueChange={(next: string) => {
                change({ placeId: next })
              }}
            >
              <SelectTrigger id={`${ids}-place`} data-testid="facilities-series-place" {...requiredProps('place')}>
                <SelectValue placeholder={t('facilities.rentalSeries.fields.placeChoose')} />
              </SelectTrigger>
              <SelectContent>
                {places.options.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {fieldError('place')}
          </div>
          <div className="flex flex-col gap-1">
            {form.registered ? (
              <div
                id={`${ids}-renter`}
                {...{ [FIELD_GROUP_ATTRIBUTE]: '' }}
                role="group"
                aria-labelledby={`${ids}-renter-label`}
                aria-describedby={problemOf(problems, fieldIds.renter) ? fieldErrorId(fieldIds.renter) : undefined}
                className={['flex flex-col gap-1', groupFrame('renter')].filter(Boolean).join(' ')}
                data-testid="facilities-series-renter-search"
              >
                <Label id={`${ids}-renter-label`}>
                  {t('facilities.slot.renter')}
                  <RequiredMark srLabel={t('foundation.forms.required')} />
                </Label>
                <LookupSelect
                  value={renterItem}
                  onChange={chooseRenter}
                  fetchItems={fetchRenters}
                  minQuery={2}
                  placeholder={form.renter?.displayName ?? t('facilities.rentals.renter.placeholder')}
                  searchPlaceholder={t('facilities.slot.renterSearch')}
                  emptyLabel={t('facilities.rentals.renter.empty')}
                  loadingLabel={t('facilities.common.loading')}
                  clearLabel={t('facilities.rentals.renter.clear')}
                  selectLabel={t('facilities.rentals.renter.select')}
                  selectedLabel={t('facilities.rentals.renter.selected')}
                  disabled={busy}
                />
                {form.renter ? (
                  <p className="text-muted-foreground text-xs" data-testid="facilities-series-renter-chosen">
                    {t('facilities.slot.renterChosen', {
                      name: form.renter.displayName,
                      type: t(`facilities.slot.renterType.${form.renter.renterType}`),
                    })}
                  </p>
                ) : null}
              </div>
            ) : (
              <>
                <Label htmlFor={`${ids}-renter-name`}>
                  {t('facilities.rentals.fields.renterName')}
                  <RequiredMark />
                </Label>
                <Input
                  id={`${ids}-renter-name`}
                  value={form.renterName}
                  maxLength={200}
                  disabled={busy}
                  data-testid="facilities-series-renter-name"
                  {...requiredProps('renter')}
                  onChange={(event) => {
                    change({ renterName: event.target.value })
                  }}
                />
              </>
            )}
            {fieldError('renter')}
            <div>
              <Button
                type="button"
                variant="link"
                size="sm"
                className="h-auto px-0"
                disabled={busy}
                data-testid="facilities-series-renter-mode"
                onClick={() => {
                  change({ registered: !form.registered, renter: null })
                }}
              >
                {form.registered ? t('facilities.slot.renterUnregistered') : t('facilities.slot.renterRegistered')}
              </Button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${ids}-category`}>
              {t('facilities.rates.fields.category')}
              <RequiredMark />
            </Label>
            <Select
              value={form.category}
              disabled={busy}
              onValueChange={(next: string) => {
                change({ category: next })
              }}
            >
              <SelectTrigger
                id={`${ids}-category`}
                data-testid="facilities-series-category"
                {...requiredProps('category')}
              >
                <SelectValue placeholder={t('facilities.rentals.fields.category.choose')} />
              </SelectTrigger>
              <SelectContent>
                {RENTER_CATEGORIES.map((entry) => (
                  <SelectItem key={entry} value={entry}>
                    {t(`facilities.rates.category.${entry}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {fieldError('category')}
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${ids}-units`}>{t('facilities.rentals.fields.units')}</Label>
            <Select
              value={String(form.units)}
              disabled={busy}
              onValueChange={(next: string) => {
                change({ units: Number(next) })
              }}
            >
              <SelectTrigger id={`${ids}-units`} data-testid="facilities-series-units">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {UNIT_CHOICES.map((count) => (
                  <SelectItem key={count} value={String(count)}>
                    {t('facilities.rentals.units.option', { units: count, minutes: count * 90 })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <fieldset
          id={`${ids}-weekdays`}
          {...{ [FIELD_GROUP_ATTRIBUTE]: '' }}
          aria-describedby={problemOf(problems, fieldIds.weekdays) ? fieldErrorId(fieldIds.weekdays) : undefined}
          className="flex flex-col gap-2"
        >
          <legend className="text-sm font-medium">
            {t('facilities.rentalSeries.fields.weekdays')}
            <RequiredMark srLabel={t('foundation.forms.required')} />
          </legend>
          <div
            className={['flex flex-wrap gap-2', groupFrame('weekdays')].filter(Boolean).join(' ')}
            data-testid="facilities-series-weekdays"
          >
            {WEEKDAYS.map((day) => {
              const pressed = form.weekdays.includes(day)
              return (
                <Button
                  key={day}
                  type="button"
                  size="sm"
                  className="min-h-11 min-w-11"
                  variant={pressed ? 'default' : 'outline'}
                  aria-pressed={pressed}
                  disabled={busy}
                  data-testid={`facilities-series-weekday-${String(day)}`}
                  onClick={() => {
                    change({
                      weekdays: pressed
                        ? form.weekdays.filter((entry) => entry !== day)
                        : [...form.weekdays, day].sort((a, b) => a - b),
                    })
                  }}
                >
                  <span aria-hidden="true">{t(`facilities.weekdays.short.${String(day)}`)}</span>
                  <span className="sr-only">{t(`facilities.weekdays.long.${String(day)}`)}</span>
                </Button>
              )
            })}
          </div>
          {fieldError('weekdays')}
        </fieldset>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-4">
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${ids}-interval`}>{t('facilities.rentalSeries.fields.interval')}</Label>
            <Select
              value={String(form.interval)}
              disabled={busy}
              onValueChange={(next: string) => {
                change({ interval: Number(next) })
              }}
            >
              <SelectTrigger id={`${ids}-interval`} data-testid="facilities-series-interval">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {INTERVALS.map((weeks) => (
                  <SelectItem key={weeks} value={String(weeks)}>
                    {weeks === 1
                      ? t('facilities.rentalSeries.pattern.weekly')
                      : t('facilities.rentalSeries.pattern.everyN', { weeks })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${ids}-time`}>
              {t('facilities.rentalSeries.fields.startTime')}
              <RequiredMark />
            </Label>
            <Input
              id={`${ids}-time`}
              type="time"
              value={form.startTime}
              disabled={busy}
              data-testid="facilities-series-start-time"
              {...requiredProps('time')}
              onChange={(event) => {
                change({ startTime: event.target.value.slice(0, 5) })
              }}
            />
            {fieldError('time')}
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${ids}-from`}>
              {t('facilities.rentalSeries.fields.startsOn')}
              <RequiredMark />
            </Label>
            <Input
              id={`${ids}-from`}
              type="date"
              value={form.startsOn}
              disabled={busy}
              data-testid="facilities-series-starts-on"
              {...requiredProps('from')}
              onChange={(event) => {
                change({ startsOn: event.target.value })
              }}
            />
            {fieldError('from')}
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${ids}-to`}>
              {t('facilities.rentalSeries.fields.endsOn')}
              <RequiredMark />
            </Label>
            <Input
              id={`${ids}-to`}
              type="date"
              value={form.endsOn}
              disabled={busy}
              data-testid="facilities-series-ends-on"
              {...requiredProps('to')}
              onChange={(event) => {
                change({ endsOn: event.target.value })
              }}
            />
            {fieldError('to')}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor={`${ids}-exdate`}>{t('facilities.rentalSeries.fields.exdates')}</Label>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              id={`${ids}-exdate`}
              type="date"
              className="w-auto"
              value={exdate}
              disabled={busy}
              data-testid="facilities-series-exdate"
              {...fieldProblemProps(problems, fieldIds.exdate)}
              onChange={(event) => {
                setExdate(event.target.value)
              }}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-11"
              disabled={busy || !exdate || form.exdates.includes(exdate)}
              data-testid="facilities-series-exdate-add"
              onClick={() => {
                change({ exdates: [...form.exdates, exdate].sort() })
                setExdate('')
              }}
            >
              {t('facilities.rentalSeries.actions.addExdate')}
            </Button>
          </div>
          {fieldError('exdate')}
          {form.exdates.length > 0 ? (
            <ul className="flex flex-wrap gap-2" aria-label={t('facilities.rentalSeries.fields.exdates')}>
              {form.exdates.map((date) => (
                <li key={date}>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-11"
                    disabled={busy}
                    aria-label={t('facilities.rentalSeries.actions.removeExdate', { date })}
                    onClick={() => {
                      change({ exdates: form.exdates.filter((entry) => entry !== date) })
                    }}
                  >
                    {date} ✕
                  </Button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-medium">{t('facilities.rentals.fields.contact')}</legend>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="flex flex-col gap-1">
              <Label htmlFor={`${ids}-contact-name`}>{t('facilities.rentals.fields.contactName')}</Label>
              <Input
                id={`${ids}-contact-name`}
                value={form.contactName}
                maxLength={200}
                autoComplete="off"
                disabled={busy}
                data-testid="facilities-series-contact-name"
                onChange={(event) => {
                  change({ contactName: event.target.value })
                }}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor={`${ids}-contact-phone`}>{t('facilities.rentals.fields.contactPhone')}</Label>
              <Input
                id={`${ids}-contact-phone`}
                type="tel"
                value={form.contactPhone}
                maxLength={50}
                autoComplete="off"
                disabled={busy}
                data-testid="facilities-series-contact-phone"
                onChange={(event) => {
                  change({ contactPhone: event.target.value })
                }}
              />
            </div>
            <div className="flex flex-col gap-1">
              <Label htmlFor={`${ids}-contact-email`}>{t('facilities.rentals.fields.contactEmail')}</Label>
              <Input
                id={`${ids}-contact-email`}
                type="email"
                value={form.contactEmail}
                maxLength={320}
                autoComplete="off"
                disabled={busy}
                data-testid="facilities-series-contact-email"
                onChange={(event) => {
                  change({ contactEmail: event.target.value })
                }}
              />
            </div>
          </div>
        </fieldset>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${ids}-purpose`}>{t('facilities.slot.rentalPurpose')}</Label>
            <Input
              id={`${ids}-purpose`}
              value={form.purpose}
              maxLength={500}
              disabled={busy}
              onChange={(event) => {
                change({ purpose: event.target.value })
              }}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${ids}-via`}>{t('facilities.rentals.fields.requestedVia')}</Label>
            <Select
              value={form.via}
              disabled={busy}
              onValueChange={(next: string) => {
                change({ via: STAFF_REQUESTED_VIA.find((entry) => entry === next) ?? 'phone' })
              }}
            >
              <SelectTrigger id={`${ids}-via`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STAFF_REQUESTED_VIA.map((entry) => (
                  <SelectItem key={entry} value={entry}>
                    {t(`facilities.rentals.requestedVia.${entry}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <Label htmlFor={`${ids}-notes`}>{t('facilities.rentals.fields.notes')}</Label>
          <Textarea
            id={`${ids}-notes`}
            rows={2}
            maxLength={2000}
            value={form.notes}
            disabled={busy}
            onChange={(event) => {
              change({ notes: event.target.value })
            }}
          />
        </div>

        {billingAccess ? (
          <BillingFields
            value={billing}
            disabled={busy}
            errors={billingErrors}
            testIdPrefix="facilities-series"
            onChange={(next, field) => {
              billingTouched.current = true
              setBilling(next)
              setDirty(true)
              setBillingErrors((current) => ({ ...current, [field]: undefined }))
            }}
          />
        ) : null}

        <div className="flex items-center gap-2">
          <Checkbox
            id={`${ids}-accepted`}
            checked={form.accepted}
            disabled={busy}
            onCheckedChange={(value) => {
              change({ accepted: value === true })
            }}
          />
          <Label htmlFor={`${ids}-accepted`}>
            {t('facilities.rentals.fields.regulationsAccepted', {
              via: t(`facilities.rentals.requestedVia.${form.via}.short`),
            })}
          </Label>
        </div>

        <div className="flex justify-end">
          <Button type="submit" className="min-h-11" disabled={busy} data-testid="facilities-series-check">
            {checking ? t('facilities.common.loading') : t('facilities.rentalSeries.actions.check')}
          </Button>
        </div>
      </form>

      {problem ? (
        <p className="text-destructive text-sm" role="alert" data-testid="facilities-series-problem">
          {problem}
        </p>
      ) : null}

      <section aria-live="polite" className="flex flex-col gap-3" data-testid="facilities-series-preview">
        {quote ? (
          <>
            <h2
              ref={summaryRef}
              tabIndex={-1}
              className="text-base font-semibold outline-none"
              data-testid="facilities-series-summary"
            >
              {t('facilities.rentalSeries.preview.summary', {
                free: quote.totals.free,
                blocked: quote.totals.dates - quote.totals.free,
                amount: formatMoney(quote.totals.amount, quote.currency, locale),
              })}
            </h2>
            <ul className="flex flex-col gap-2">
              {quote.dates.map((date) => (
                <li
                  key={date.date}
                  className="border-border flex flex-col gap-1 rounded-md border p-3"
                  data-testid={`facilities-series-date-${date.date}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium tabular-nums">
                      {formatRentalSlot(date.startsAt, date.endsAt, timeZone, locale)}
                    </span>
                    {date.issues.length === 0 ? (
                      <StatusTag status="success">
                        {t('facilities.rentalSeries.preview.free', {
                          amount: date.amount === null ? '' : formatMoney(date.amount, quote.currency, locale),
                        })}
                      </StatusTag>
                    ) : (
                      <StatusTag status="error">{t('facilities.rentalSeries.preview.blocked')}</StatusTag>
                    )}
                  </div>
                  {date.issues.map((issue) => (
                    <p
                      key={issue.code}
                      className="text-destructive text-sm"
                      data-testid={`facilities-series-issue-${date.date}-${issue.code}`}
                    >
                      ✕ {codedMessage({ code: issue.code }, t) ?? issue.code}
                      {(issue.conflicts ?? []).length > 0
                        ? ` — ${(issue.conflicts ?? []).map((conflict) => conflictLabel(t, conflict, timeZone, locale)).join('; ')}`
                        : ''}
                    </p>
                  ))}
                  {date.warnings.includes('pending_request') ? (
                    <p className="text-sm" data-testid={`facilities-series-warning-${date.date}`}>
                      ⚠ {t('facilities.rentalSeries.preview.pendingRequest')}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
            {blocked.length > 0 ? (
              <div className="flex items-center gap-2">
                <Checkbox
                  id={`${ids}-skip`}
                  checked={skip}
                  disabled={busy}
                  data-testid="facilities-series-skip"
                  onCheckedChange={(value) => {
                    setSkip(value === true)
                  }}
                />
                <Label htmlFor={`${ids}-skip`}>
                  {t('facilities.rentalSeries.preview.skip', { count: blocked.length })}
                </Label>
              </div>
            ) : null}
          </>
        ) : (
          <p className="text-muted-foreground text-sm" data-testid="facilities-series-preview-empty">
            {t('facilities.rentalSeries.preview.empty')}
          </p>
        )}
      </section>

      <div className="flex flex-wrap justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={saving}
          onClick={() => {
            void (async () => {
              if (
                dirty &&
                !(await confirm({
                  title: t('facilities.rentalSeries.leave.title'),
                  text: t('facilities.rentalSeries.leave.text'),
                  confirmText: t('facilities.rentalSeries.leave.confirm'),
                }))
              ) {
                return
              }
              setDirty(false)
              router.back()
            })()
          }}
        >
          {t('facilities.common.cancel')}
        </Button>
        <Button
          type="button"
          className="min-h-11"
          disabled={!canSave}
          data-testid="facilities-series-save"
          onClick={() => void save()}
        >
          {saving ? t('facilities.common.saving') : t('facilities.rentalSeries.actions.save')}
        </Button>
      </div>
      {ConfirmDialogElement}
    </div>
  )
}
