'use client'
// `/club/open-events/[clubEventId]/setup` — the sign-up settings of a club event the caller organises (open tournaments
// spec M-OE2, REQ-OE01, BR-OE5, BR-OE6, BR-OE7, DD-OE10, DD-OE12; #1111). A Tailwind member form (no CrudForm): the
// sign-up switch, the deadline as a date and a time read in the club's zone, the contact shown to entrants, the rules
// link, the information text, the partner clubs as chips, the organisers (named only by those who may name them) and
// the category list (add, edit, remove, reorder). Fees are typed in the club's currency and sent in minor units. Each
// save sends the `updatedAt` it was read with: a 409 shows the record-conflict banner with a reload, a refusal names
// the problem and marks the field. States: loading, error with retry, "not found" (unknown, another club's or not
// organised), a cancelled event (read only) and a non-public one (sign-up cannot be switched on). Since #1403 the sign-up
// form's full address shows with Copy and Share, greyed out with the reason until it works.
import * as React from 'react'
import Link from 'next/link'
import { X } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { dismissRecordConflict, showRecordConflict } from '@open-mercato/ui/backend/conflicts'
import { ErrorMessage } from '@open-mercato/ui/backend/detail'
import { Alert, AlertDescription } from '@open-mercato/ui/primitives/alert'
import { Button } from '@open-mercato/ui/primitives/button'
import { Switch } from '@open-mercato/ui/primitives/switch'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import {
  MemberSkeleton,
  Notice,
  ShareableAddress,
  StatusTag,
  shareableAddressLabels,
  useClubVocabularyT,
} from '@vereino/ui'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { errorCodes } from '../../lib/error-codes'
import { CATEGORY_KINDS, SETUP_LIMITS, type CategoryKind } from '../../lib/setup'
import { OpenEventsClubFrame } from './OpenEventsClubFrame'
import {
  CLUB_OPEN_EVENTS_HREF,
  OPEN_EVENTS_QUERY_KEY,
  eventDatesLabel,
  moneyInput,
  moneyMinor,
  openEventQueryKey,
  saveOpenEvent,
  useOpenEvent,
  zonedWallInstant,
  zonedWallTime,
  type OpenEventDetail,
  type OpenEventLoad,
  type OpenEventSaveBody,
} from './open-events-client'

// --- The draft the form edits ---

type CategoryDraft = {
  key: string
  id: string | null
  name: string
  kind: CategoryKind
  yearFrom: string
  yearTo: string
  places: string
  feeStandard: string
  feeMember: string
  feePartner: string
}

type PartnerDraft = { key: string; id: string | null; name: string; institutionId: string | null }

type Draft = {
  signupEnabled: boolean
  deadlineDate: string
  deadlineTime: string
  contactName: string
  contactEmail: string
  contactPhone: string
  rulesUrl: string
  informationText: string
  partners: PartnerDraft[]
  organisers: string[]
  categories: CategoryDraft[]
}

let draftKeySequence = 0
const nextKey = (): string => {
  draftKeySequence += 1
  return `draft-${String(draftKeySequence)}`
}

function draftOf(detail: OpenEventDetail): Draft {
  const open = detail.openEvent
  const deadline = zonedWallTime(open?.signupClosesAt, detail.defaults.timeZone)
  return {
    signupEnabled: open?.signupEnabled ?? false,
    deadlineDate: deadline.date,
    deadlineTime: deadline.time,
    contactName: open?.contactName ?? '',
    contactEmail: open?.contactEmail ?? '',
    // The club's phone is the contact of a first set-up (M-OE2).
    contactPhone: open ? (open.contactPhone ?? '') : (detail.defaults.contactPhone ?? ''),
    rulesUrl: open?.rulesUrl ?? '',
    informationText: open?.informationText ?? '',
    partners: (open?.partnerClubs ?? []).map((partner) => ({ key: nextKey(), ...partner })),
    organisers: [...(open?.organizerPersonIds ?? [])],
    categories: detail.categories.map((category) => ({
      key: nextKey(),
      id: category.id,
      name: category.name,
      kind: category.kind,
      yearFrom: String(category.birthYearFrom),
      yearTo: String(category.birthYearTo),
      places: category.places === null ? '' : String(category.places),
      feeStandard: moneyInput(category.feeStandard),
      feeMember: moneyInput(category.feeMember),
      feePartner: moneyInput(category.feePartner),
    })),
  }
}

function emptyCategory(): CategoryDraft {
  return {
    key: nextKey(),
    id: null,
    name: '',
    kind: 'team',
    yearFrom: '',
    yearTo: '',
    places: '',
    feeStandard: '',
    feeMember: '',
    feePartner: '',
  }
}

/** Field name (the API's: `signupClosesAt`, `categories.0.feeStandard`, …) → the catalog key of its problem. */
type FieldProblems = Record<string, string>

const YEAR = /^\d{4}$/

function yearOf(text: string): number | null {
  const value = text.trim()
  if (!YEAR.test(value)) return null
  const year = Number(value)
  return year >= 1900 && year <= 2100 ? year : null
}

function feeOf(text: string, field: string, problems: FieldProblems, required: boolean): number | null {
  const minor = moneyMinor(text)
  if (minor === null) {
    if (required) problems[field] = 'open_events.club.setup.validation.required'
    return null
  }
  if (Number.isNaN(minor) || minor > SETUP_LIMITS.fee) {
    problems[field] = 'open_events.club.setup.validation.money'
    return null
  }
  return minor
}

/** The save body of a draft, or the problems the form finds before sending. */
function bodyOf(
  draft: Draft,
  detail: OpenEventDetail,
): { body: OpenEventSaveBody; problems: null } | { body: null; problems: FieldProblems } {
  const problems: FieldProblems = {}
  let signupClosesAt: string | null = null
  if (draft.deadlineDate || draft.deadlineTime) {
    signupClosesAt = zonedWallInstant(draft.deadlineDate, draft.deadlineTime, detail.defaults.timeZone)
    if (!signupClosesAt) problems.signupClosesAt = 'open_events.club.setup.validation.deadline'
  }
  const categories = draft.categories.map((category, index) => {
    const at = `categories.${String(index)}`
    if (!category.name.trim()) problems[`${at}.name`] = 'open_events.club.setup.validation.required'
    const birthYearFrom = yearOf(category.yearFrom)
    if (birthYearFrom === null) problems[`${at}.birthYearFrom`] = 'open_events.club.setup.validation.year'
    const birthYearTo = yearOf(category.yearTo)
    if (birthYearTo === null) problems[`${at}.birthYearTo`] = 'open_events.club.setup.validation.year'
    let places: number | null = null
    if (category.places.trim()) {
      const value = Number(category.places.trim())
      if (!Number.isInteger(value) || value < 1 || value > SETUP_LIMITS.places) {
        problems[`${at}.places`] = 'open_events.club.setup.validation.places'
      } else {
        places = value
      }
    }
    const feeStandard = feeOf(category.feeStandard, `${at}.feeStandard`, problems, true)
    const feeMember =
      category.kind === 'individual' ? feeOf(category.feeMember, `${at}.feeMember`, problems, false) : null
    const feePartner = feeOf(category.feePartner, `${at}.feePartner`, problems, false)
    return {
      id: category.id,
      name: category.name.trim(),
      kind: category.kind,
      birthYearFrom: birthYearFrom ?? 0,
      birthYearTo: birthYearTo ?? 0,
      places,
      feeStandard: feeStandard ?? 0,
      feeMember,
      feePartner,
    }
  })
  if (Object.keys(problems).length > 0) return { body: null, problems }
  return {
    problems: null,
    body: {
      signupEnabled: draft.signupEnabled,
      signupClosesAt,
      contactName: draft.contactName,
      contactEmail: draft.contactEmail,
      contactPhone: draft.contactPhone,
      rulesUrl: draft.rulesUrl,
      informationText: draft.informationText,
      ...(detail.canNameOrganisers ? { organizerPersonIds: draft.organisers } : {}),
      partnerClubs: draft.partners.map((partner) => ({
        id: partner.id,
        name: partner.name,
        institutionId: partner.institutionId,
      })),
      categories,
      updatedAt: detail.openEvent?.updatedAt ?? null,
    },
  }
}

const KNOWN_CODES = new Set<string>(errorCodes.map((entry) => entry.code))

/** The problem of a field: its own, or one the API named for a containing field (`categories` → every category). */
function problemOf(problems: FieldProblems, field: string): string | null {
  if (problems[field]) return problems[field]
  for (const [name, key] of Object.entries(problems)) {
    if (field.startsWith(`${name}.`)) return key
  }
  return null
}

// --- Pieces ---

const FIELD_CLASS =
  'border-input bg-background focus-visible:ring-ring min-h-11 w-full rounded-md border px-3 text-base focus-visible:ring-2 focus-visible:outline-none aria-invalid:border-destructive'

type FieldProps = {
  id: string
  label: string
  hint?: string | null
  problem?: string | null
  children: (aria: {
    id: string
    'aria-invalid': boolean | undefined
    'aria-describedby': string | undefined
  }) => React.ReactNode
}

function Field({ id, label, hint, problem, children }: FieldProps) {
  const hintId = `${id}-hint`
  const problemId = `${id}-problem`
  const describedBy = [hint ? hintId : null, problem ? problemId : null].filter(Boolean).join(' ')
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      {children({ id, 'aria-invalid': problem ? true : undefined, 'aria-describedby': describedBy || undefined })}
      {hint ? (
        <p id={hintId} className="text-muted-foreground text-xs">
          {hint}
        </p>
      ) : null}
      {problem ? (
        <p id={problemId} className="text-destructive text-sm">
          {problem}
        </p>
      ) : null}
    </div>
  )
}

function CategoryRow({
  category,
  index,
  count,
  currency,
  problem,
  onChange,
  onRemove,
  onMove,
  disabled,
}: {
  category: CategoryDraft
  index: number
  count: number
  currency: string
  problem: (field: string) => string | null
  onChange: (patch: Partial<CategoryDraft>) => void
  onRemove: () => void
  onMove: (offset: -1 | 1) => void
  disabled: boolean
}) {
  const t = useClubVocabularyT(useT(), apiCall)
  const base = `open-event-category-${category.key}`
  const at = `categories.${String(index)}`
  const headingId = `${base}-heading`
  const title = category.name.trim() || t('open_events.club.setup.category.title', { number: index + 1 })
  return (
    <li
      className="bg-card flex flex-col gap-3 rounded-lg border p-4"
      data-testid="open-event-category"
      aria-labelledby={headingId}
    >
      <h3 id={headingId} className="font-semibold break-words">
        {title}
      </h3>
      <Field id={`${base}-name`} label={t('open_events.club.setup.category.name')} problem={problem(`${at}.name`)}>
        {(aria) => (
          <input
            {...aria}
            className={FIELD_CLASS}
            data-testid="category-name"
            value={category.name}
            maxLength={SETUP_LIMITS.categoryName}
            disabled={disabled}
            onChange={(event) => {
              onChange({ name: event.target.value })
            }}
          />
        )}
      </Field>
      <Field id={`${base}-kind`} label={t('open_events.club.setup.category.kind')} problem={problem(`${at}.kind`)}>
        {(aria) => (
          <select
            {...aria}
            className={FIELD_CLASS}
            data-testid="category-kind"
            value={category.kind}
            disabled={disabled}
            onChange={(event) => {
              onChange({ kind: event.target.value === 'individual' ? 'individual' : 'team' })
            }}
          >
            {CATEGORY_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {t(`open_events.kind.${kind}`)}
              </option>
            ))}
          </select>
        )}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field
          id={`${base}-year-from`}
          label={t('open_events.club.setup.category.yearFrom')}
          problem={problem(`${at}.birthYearFrom`)}
        >
          {(aria) => (
            <input
              {...aria}
              type="number"
              inputMode="numeric"
              min={1900}
              max={2100}
              className={FIELD_CLASS}
              data-testid="category-year-from"
              value={category.yearFrom}
              disabled={disabled}
              onChange={(event) => {
                onChange({ yearFrom: event.target.value })
              }}
            />
          )}
        </Field>
        <Field
          id={`${base}-year-to`}
          label={t('open_events.club.setup.category.yearTo')}
          problem={problem(`${at}.birthYearTo`)}
        >
          {(aria) => (
            <input
              {...aria}
              type="number"
              inputMode="numeric"
              min={1900}
              max={2100}
              className={FIELD_CLASS}
              data-testid="category-year-to"
              value={category.yearTo}
              disabled={disabled}
              onChange={(event) => {
                onChange({ yearTo: event.target.value })
              }}
            />
          )}
        </Field>
      </div>
      <Field
        id={`${base}-places`}
        label={t('open_events.club.setup.category.places')}
        hint={t('open_events.club.setup.category.placesHint')}
        problem={problem(`${at}.places`)}
      >
        {(aria) => (
          <input
            {...aria}
            type="number"
            inputMode="numeric"
            min={1}
            max={SETUP_LIMITS.places}
            className={FIELD_CLASS}
            data-testid="category-places"
            value={category.places}
            disabled={disabled}
            onChange={(event) => {
              onChange({ places: event.target.value })
            }}
          />
        )}
      </Field>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field
          id={`${base}-fee-standard`}
          label={t('open_events.club.setup.category.feeStandard', { currency })}
          problem={problem(`${at}.feeStandard`)}
        >
          {(aria) => (
            <input
              {...aria}
              inputMode="decimal"
              className={FIELD_CLASS}
              data-testid="category-fee-standard"
              value={category.feeStandard}
              disabled={disabled}
              onChange={(event) => {
                onChange({ feeStandard: event.target.value })
              }}
            />
          )}
        </Field>
        {category.kind === 'individual' ? (
          <Field
            id={`${base}-fee-member`}
            label={t('open_events.club.setup.category.feeMember', { currency })}
            hint={t('open_events.club.setup.category.optionalFeeHint')}
            problem={problem(`${at}.feeMember`)}
          >
            {(aria) => (
              <input
                {...aria}
                inputMode="decimal"
                className={FIELD_CLASS}
                data-testid="category-fee-member"
                value={category.feeMember}
                disabled={disabled}
                onChange={(event) => {
                  onChange({ feeMember: event.target.value })
                }}
              />
            )}
          </Field>
        ) : null}
        <Field
          id={`${base}-fee-partner`}
          label={t('open_events.club.setup.category.feePartner', { currency })}
          hint={t('open_events.club.setup.category.optionalFeeHint')}
          problem={problem(`${at}.feePartner`)}
        >
          {(aria) => (
            <input
              {...aria}
              inputMode="decimal"
              className={FIELD_CLASS}
              data-testid="category-fee-partner"
              value={category.feePartner}
              disabled={disabled}
              onChange={(event) => {
                onChange({ feePartner: event.target.value })
              }}
            />
          )}
        </Field>
      </div>
      {problem(`${at}.id`) ? <p className="text-destructive text-sm">{problem(`${at}.id`)}</p> : null}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          data-testid="category-up"
          disabled={disabled || index === 0}
          aria-label={t('open_events.club.setup.category.upLabel', { name: title })}
          onClick={() => {
            onMove(-1)
          }}
        >
          {t('open_events.club.setup.category.up')}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          data-testid="category-down"
          disabled={disabled || index === count - 1}
          aria-label={t('open_events.club.setup.category.downLabel', { name: title })}
          onClick={() => {
            onMove(1)
          }}
        >
          {t('open_events.club.setup.category.down')}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          data-testid="category-remove"
          disabled={disabled}
          aria-label={t('open_events.club.setup.category.removeLabel', { name: title })}
          onClick={onRemove}
        >
          {t('open_events.club.setup.category.remove')}
        </Button>
      </div>
    </li>
  )
}

// --- The form ---

type Outcome = { kind: 'saved' } | { kind: 'error'; message: string }

function SetupForm({
  clubEventId,
  detail,
  reload,
}: {
  clubEventId: string
  detail: OpenEventDetail
  reload: () => void
}) {
  const t = useClubVocabularyT(useT(), apiCall)
  const locale = useLocale()
  const queryClient = useQueryClient()
  const formId = React.useId()
  const [draft, setDraft] = React.useState<Draft>(() => draftOf(detail))
  const [loaded, setLoaded] = React.useState(detail)
  const [problems, setProblems] = React.useState<FieldProblems>({})
  const [outcome, setOutcome] = React.useState<Outcome | null>(null)
  const [saving, setSaving] = React.useState(false)
  const [partnerName, setPartnerName] = React.useState('')
  const alertRef = React.useRef<HTMLDivElement>(null)

  // A reload or a save brings a new detail: the form starts again from it.
  if (loaded !== detail) {
    setLoaded(detail)
    setDraft(draftOf(detail))
    setProblems({})
  }

  React.useEffect(() => {
    if (outcome?.kind === 'error') alertRef.current?.focus()
  }, [outcome])

  const timeZone = detail.defaults.timeZone
  const currency = detail.defaults.currency
  const cancelled = detail.clubEvent.status === 'cancelled'
  const problemText = (field: string): string | null => {
    const key = problemOf(problems, field)
    return key ? t(key) : null
  }
  const patch = (next: Partial<Draft>) => {
    setDraft((current) => ({ ...current, ...next }))
  }
  const patchCategory = (key: string, next: Partial<CategoryDraft>) => {
    setDraft((current) => ({
      ...current,
      categories: current.categories.map((category) => (category.key === key ? { ...category, ...next } : category)),
    }))
  }
  const moveCategory = (index: number, offset: -1 | 1) => {
    setDraft((current) => {
      const target = index + offset
      if (target < 0 || target >= current.categories.length) return current
      const categories = [...current.categories]
      const [moved] = categories.splice(index, 1)
      categories.splice(target, 0, moved)
      return { ...current, categories }
    })
  }

  const addPartner = (name: string, institutionId: string | null) => {
    const trimmed = name.trim().replace(/\s+/g, ' ')
    if (!trimmed) return
    setDraft((current) => {
      if (current.partners.length >= SETUP_LIMITS.partnerClubs) return current
      const key = trimmed.toLocaleLowerCase(locale)
      if (current.partners.some((partner) => partner.name.toLocaleLowerCase(locale) === key)) return current
      return { ...current, partners: [...current.partners, { key: nextKey(), id: null, name: trimmed, institutionId }] }
    })
  }
  const pickedInstitutions = new Set(draft.partners.flatMap((partner) => partner.institutionId ?? []))
  const institutionChoices = detail.partnerClubOptions.filter((option) => !pickedInstitutions.has(option.institutionId))

  const onSubmit = async (event: React.SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (saving) return
    setOutcome(null)
    const built = bodyOf(draft, detail)
    if (built.problems) {
      setProblems(built.problems)
      setOutcome({ kind: 'error', message: t('open_events.club.setup.invalid') })
      return
    }
    setProblems({})
    setSaving(true)
    const result = await saveOpenEvent(clubEventId, built.body)
    setSaving(false)
    if (result.status === 'ok') {
      dismissRecordConflict()
      const saved: OpenEventLoad = { status: 'ok', detail: result.detail }
      queryClient.setQueryData<OpenEventLoad>(openEventQueryKey(clubEventId), () => saved)
      void queryClient.invalidateQueries({ queryKey: [OPEN_EVENTS_QUERY_KEY] })
      setOutcome({ kind: 'saved' })
      return
    }
    if (result.status === 'conflict') {
      showRecordConflict({ message: t('open_events.club.setup.conflict'), onRefresh: reload })
      setOutcome({ kind: 'error', message: t('open_events.club.setup.conflict') })
      return
    }
    if (result.status === 'not_found') {
      setOutcome({ kind: 'error', message: t('open_events.errors.open_event_not_found') })
      return
    }
    if (result.status === 'invalid') {
      const message =
        result.code && KNOWN_CODES.has(result.code)
          ? t(`open_events.errors.${result.code}`)
          : t('open_events.club.setup.invalid')
      setProblems(Object.fromEntries(result.fields.map((field) => [field, ''])))
      setOutcome({ kind: 'error', message })
      return
    }
    setOutcome({ kind: 'error', message: t('open_events.club.setup.failed') })
  }

  // A field the API named carries the alert's text; a field the form found carries its own.
  const fieldProblem = (field: string): string | null => {
    const key = problemOf(problems, field)
    if (key === null) return null
    if (key === '') return outcome?.kind === 'error' ? outcome.message : null
    return problemText(field)
  }

  const dates = eventDatesLabel(detail.clubEvent.startsAt, detail.clubEvent.endsAt, locale, timeZone)
  const organiserNames = detail.organiserOptions.filter((option) => draft.organisers.includes(option.personId))
  const organisersFull = draft.organisers.length >= SETUP_LIMITS.organisers
  const id = (name: string) => `${formId}-${name}`

  return (
    <form
      className="flex flex-col gap-6"
      noValidate
      aria-labelledby={id('heading')}
      data-testid="open-event-setup-form"
      onSubmit={(event) => void onSubmit(event)}
    >
      <header className="flex flex-col gap-2">
        <h1 id={id('heading')} className="text-xl font-semibold break-words">
          {t('open_events.club.setup.heading', { name: detail.clubEvent.name })}
        </h1>
        <div className="flex flex-wrap items-center gap-2">
          {dates ? <span className="text-muted-foreground text-sm">{dates}</span> : null}
          {cancelled ? (
            <StatusTag status="canceled">{t('open_events.club.list.status.cancelled')}</StatusTag>
          ) : detail.clubEvent.isPublic ? (
            <StatusTag status="success">{t('open_events.club.setup.public')}</StatusTag>
          ) : (
            <StatusTag status="neutral">{t('open_events.club.setup.notPublicTag')}</StatusTag>
          )}
        </div>
      </header>

      {cancelled ? (
        <Alert style="light" status="warning" data-testid="open-event-cancelled">
          <AlertDescription>{t('open_events.club.setup.cancelled')}</AlertDescription>
        </Alert>
      ) : null}
      {!detail.clubEvent.isPublic && !cancelled ? (
        <Notice data-testid="open-event-not-public">{t('open_events.club.setup.notPublic')}</Notice>
      ) : null}
      {detail.signupUrl && !cancelled ? (
        <ShareableAddress
          url={detail.signupUrl}
          available={detail.clubPageEnabled && detail.clubEvent.isPublic && detail.openEvent?.signupEnabled === true}
          reason={t('open_events.club.setup.signupAddress.notYet')}
          labels={shareableAddressLabels(t, t('open_events.club.setup.signupAddress'))}
          title={detail.clubEvent.name}
          notify={flash}
          testId="open-event-signup-address"
        />
      ) : null}

      <fieldset className="flex flex-col gap-4" disabled={cancelled}>
        <legend className="mb-2 text-lg font-semibold">{t('open_events.club.setup.signup')}</legend>
        <div className="flex min-h-11 items-center justify-between gap-3">
          <span className="flex flex-col gap-1">
            <label htmlFor={id('enabled')} id={id('enabled-label')} className="text-sm font-medium">
              {t('open_events.club.setup.signupEnabled')}
            </label>
            <span id={id('enabled-hint')} className="text-muted-foreground text-xs">
              {t('open_events.club.setup.signupEnabledHint')}
            </span>
          </span>
          <Switch
            id={id('enabled')}
            checked={draft.signupEnabled}
            disabled={cancelled}
            aria-labelledby={id('enabled-label')}
            aria-describedby={id('enabled-hint')}
            aria-invalid={fieldProblem('signupEnabled') ? true : undefined}
            className="min-h-11 min-w-11"
            data-testid="open-event-signup-enabled"
            onCheckedChange={(checked) => {
              patch({ signupEnabled: checked })
            }}
          />
        </div>
        {fieldProblem('signupEnabled') ? (
          <p className="text-destructive text-sm">{fieldProblem('signupEnabled')}</p>
        ) : null}
        <div className="flex flex-col gap-1">
          <span id={id('deadline-label')} className="text-sm font-medium">
            {t('open_events.club.setup.deadline')}
          </span>
          <div className="grid grid-cols-2 gap-3" role="group" aria-labelledby={id('deadline-label')}>
            <Field id={id('deadline-date')} label={t('open_events.club.setup.deadlineDate')}>
              {(aria) => (
                <input
                  {...aria}
                  type="date"
                  className={FIELD_CLASS}
                  data-testid="open-event-deadline-date"
                  aria-invalid={fieldProblem('signupClosesAt') ? true : undefined}
                  aria-describedby={id('deadline-hint')}
                  value={draft.deadlineDate}
                  onChange={(event) => {
                    patch({ deadlineDate: event.target.value })
                  }}
                />
              )}
            </Field>
            <Field id={id('deadline-time')} label={t('open_events.club.setup.deadlineTime')}>
              {(aria) => (
                <input
                  {...aria}
                  type="time"
                  className={FIELD_CLASS}
                  data-testid="open-event-deadline-time"
                  aria-invalid={fieldProblem('signupClosesAt') ? true : undefined}
                  aria-describedby={id('deadline-hint')}
                  value={draft.deadlineTime}
                  onChange={(event) => {
                    patch({ deadlineTime: event.target.value })
                  }}
                />
              )}
            </Field>
          </div>
          <p id={id('deadline-hint')} className="text-muted-foreground text-xs">
            {t('open_events.club.setup.deadlineHint', { zone: timeZone })}
          </p>
          {fieldProblem('signupClosesAt') ? (
            <p className="text-destructive text-sm">{fieldProblem('signupClosesAt')}</p>
          ) : null}
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-4" disabled={cancelled}>
        <legend className="mb-2 text-lg font-semibold">{t('open_events.club.setup.contact')}</legend>
        <Field
          id={id('contact-name')}
          label={t('open_events.club.setup.contactName')}
          problem={fieldProblem('contactName')}
        >
          {(aria) => (
            <input
              {...aria}
              autoComplete="name"
              className={FIELD_CLASS}
              data-testid="open-event-contact-name"
              maxLength={SETUP_LIMITS.contactName}
              value={draft.contactName}
              onChange={(event) => {
                patch({ contactName: event.target.value })
              }}
            />
          )}
        </Field>
        <Field
          id={id('contact-email')}
          label={t('open_events.club.setup.contactEmail')}
          problem={fieldProblem('contactEmail')}
        >
          {(aria) => (
            <input
              {...aria}
              type="email"
              autoComplete="email"
              className={FIELD_CLASS}
              data-testid="open-event-contact-email"
              maxLength={254}
              value={draft.contactEmail}
              onChange={(event) => {
                patch({ contactEmail: event.target.value })
              }}
            />
          )}
        </Field>
        <Field
          id={id('contact-phone')}
          label={t('open_events.club.setup.contactPhone')}
          problem={fieldProblem('contactPhone')}
        >
          {(aria) => (
            <input
              {...aria}
              type="tel"
              autoComplete="tel"
              className={FIELD_CLASS}
              data-testid="open-event-contact-phone"
              maxLength={SETUP_LIMITS.contactPhone}
              value={draft.contactPhone}
              onChange={(event) => {
                patch({ contactPhone: event.target.value })
              }}
            />
          )}
        </Field>
        <Field
          id={id('rules-url')}
          label={t('open_events.club.setup.rulesUrl')}
          hint={t('open_events.club.setup.rulesUrlHint')}
          problem={fieldProblem('rulesUrl')}
        >
          {(aria) => (
            <input
              {...aria}
              type="url"
              inputMode="url"
              className={FIELD_CLASS}
              data-testid="open-event-rules-url"
              maxLength={500}
              value={draft.rulesUrl}
              onChange={(event) => {
                patch({ rulesUrl: event.target.value })
              }}
            />
          )}
        </Field>
        <Field
          id={id('information')}
          label={t('open_events.club.setup.information')}
          hint={t('open_events.club.setup.informationHint', {
            count: draft.informationText.length,
            max: SETUP_LIMITS.informationText,
          })}
          problem={fieldProblem('informationText')}
        >
          {(aria) => (
            <textarea
              {...aria}
              rows={6}
              className={`${FIELD_CLASS} py-2`}
              data-testid="open-event-information"
              maxLength={SETUP_LIMITS.informationText}
              value={draft.informationText}
              onChange={(event) => {
                patch({ informationText: event.target.value })
              }}
            />
          )}
        </Field>
      </fieldset>

      <fieldset className="flex flex-col gap-3" disabled={cancelled}>
        <legend className="mb-2 text-lg font-semibold">{t('open_events.club.setup.partners')}</legend>
        <p className="text-muted-foreground text-sm">{t('open_events.club.setup.partnersHint')}</p>
        {draft.partners.length > 0 ? (
          <ul className="flex flex-wrap gap-2" aria-label={t('open_events.club.setup.partners')}>
            {draft.partners.map((partner) => (
              <li
                key={partner.key}
                className="bg-muted flex min-h-11 items-center gap-1 rounded-full border pl-3"
                data-testid="open-event-partner-chip"
              >
                <span className="break-words">{partner.name}</span>
                <Button
                  type="button"
                  variant="ghost"
                  className="min-h-11 min-w-11 rounded-full"
                  data-testid="open-event-partner-remove"
                  aria-label={t('open_events.club.setup.partnerRemove', { name: partner.name })}
                  onClick={() => {
                    setDraft((current) => ({
                      ...current,
                      partners: current.partners.filter((entry) => entry.key !== partner.key),
                    }))
                  }}
                >
                  <X aria-hidden="true" className="size-4" />
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground text-sm">{t('open_events.club.setup.partnersEmpty')}</p>
        )}
        {fieldProblem('partnerClubs') ? (
          <p className="text-destructive text-sm">{fieldProblem('partnerClubs')}</p>
        ) : null}
        <div className="flex flex-col gap-1">
          <label htmlFor={id('partner-name')} className="text-sm font-medium">
            {t('open_events.club.setup.partnerName')}
          </label>
          <div className="flex gap-2">
            <input
              id={id('partner-name')}
              className={FIELD_CLASS}
              data-testid="open-event-partner-input"
              maxLength={SETUP_LIMITS.partnerClubName}
              value={partnerName}
              onChange={(event) => {
                setPartnerName(event.target.value)
              }}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return
                event.preventDefault()
                addPartner(partnerName, null)
                setPartnerName('')
              }}
            />
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              data-testid="open-event-partner-add"
              disabled={!partnerName.trim() || draft.partners.length >= SETUP_LIMITS.partnerClubs}
              onClick={() => {
                addPartner(partnerName, null)
                setPartnerName('')
              }}
            >
              {t('open_events.club.setup.partnerAdd')}
            </Button>
          </div>
        </div>
        {detail.partnerClubOptions.length > 0 ? (
          <Field id={id('partner-institution')} label={t('open_events.club.setup.partnerPick')}>
            {(aria) => (
              <select
                {...aria}
                className={FIELD_CLASS}
                data-testid="open-event-partner-institution"
                value=""
                disabled={institutionChoices.length === 0 || draft.partners.length >= SETUP_LIMITS.partnerClubs}
                onChange={(event) => {
                  const option = detail.partnerClubOptions.find((entry) => entry.institutionId === event.target.value)
                  if (option) addPartner(option.name, option.institutionId)
                }}
              >
                <option value="">{t('open_events.club.setup.partnerPickPlaceholder')}</option>
                {institutionChoices.map((option) => (
                  <option key={option.institutionId} value={option.institutionId}>
                    {option.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
        ) : null}
      </fieldset>

      <fieldset className="flex flex-col gap-3" disabled={cancelled}>
        <legend className="mb-2 text-lg font-semibold">{t('open_events.club.setup.organisers')}</legend>
        {detail.canNameOrganisers ? (
          <>
            <p className="text-muted-foreground text-sm">
              {t('open_events.club.setup.organisersHint', { max: SETUP_LIMITS.organisers })}
            </p>
            {detail.organiserOptions.length === 0 ? (
              <p className="text-muted-foreground text-sm">{t('open_events.club.setup.organisersNone')}</p>
            ) : (
              <ul className="flex flex-col gap-1">
                {detail.organiserOptions.map((option) => {
                  const checked = draft.organisers.includes(option.personId)
                  const optionId = id(`organiser-${option.personId}`)
                  return (
                    <li key={option.personId}>
                      <label htmlFor={optionId} className="flex min-h-11 cursor-pointer items-center gap-3">
                        <input
                          id={optionId}
                          type="checkbox"
                          className="accent-primary size-5 shrink-0"
                          data-testid="open-event-organiser"
                          data-person-id={option.personId}
                          checked={checked}
                          disabled={!checked && organisersFull}
                          onChange={(event) => {
                            setDraft((current) => ({
                              ...current,
                              organisers: event.target.checked
                                ? [...current.organisers, option.personId].slice(0, SETUP_LIMITS.organisers)
                                : current.organisers.filter((personId) => personId !== option.personId),
                            }))
                          }}
                        />
                        <span className="break-words">{option.name}</span>
                      </label>
                    </li>
                  )
                })}
              </ul>
            )}
          </>
        ) : organiserNames.length > 0 ? (
          <ul className="flex flex-col gap-1" data-testid="open-event-organiser-names">
            {organiserNames.map((option) => (
              <li key={option.personId}>{option.name}</li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground text-sm">{t('open_events.club.setup.organisersEmpty')}</p>
        )}
        {fieldProblem('organizerPersonIds') ? (
          <p className="text-destructive text-sm">{fieldProblem('organizerPersonIds')}</p>
        ) : null}
      </fieldset>

      <fieldset className="flex flex-col gap-3" disabled={cancelled}>
        <legend className="mb-2 text-lg font-semibold">{t('open_events.club.setup.categories')}</legend>
        {draft.categories.length === 0 ? (
          <p className="text-muted-foreground text-sm">{t('open_events.club.setup.categoriesEmpty')}</p>
        ) : (
          <ol className="flex flex-col gap-3">
            {draft.categories.map((category, index) => (
              <CategoryRow
                key={category.key}
                category={category}
                index={index}
                count={draft.categories.length}
                currency={currency}
                problem={fieldProblem}
                disabled={cancelled}
                onChange={(next) => {
                  patchCategory(category.key, next)
                }}
                onMove={(offset) => {
                  moveCategory(index, offset)
                }}
                onRemove={() => {
                  setDraft((current) => ({
                    ...current,
                    categories: current.categories.filter((entry) => entry.key !== category.key),
                  }))
                }}
              />
            ))}
          </ol>
        )}
        {fieldProblem('categories') ? <p className="text-destructive text-sm">{fieldProblem('categories')}</p> : null}
        <div>
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            data-testid="open-event-category-add"
            disabled={draft.categories.length >= SETUP_LIMITS.categories}
            onClick={() => {
              setDraft((current) => ({ ...current, categories: [...current.categories, emptyCategory()] }))
            }}
          >
            {t('open_events.club.setup.categoryAdd')}
          </Button>
        </div>
      </fieldset>

      {outcome?.kind === 'error' ? (
        <Alert style="light" status="error" ref={alertRef} tabIndex={-1} data-testid="open-event-error">
          <AlertDescription>{outcome.message}</AlertDescription>
        </Alert>
      ) : null}
      <div role="status" aria-live="polite">
        {outcome?.kind === 'saved' ? (
          <Alert style="light" status="success" data-testid="open-event-saved">
            <AlertDescription>{t('open_events.club.setup.saved')}</AlertDescription>
          </Alert>
        ) : null}
      </div>

      <div className="bg-background sticky bottom-(--member-nav-height) z-30 -mx-4 flex flex-wrap gap-2 border-t px-4 py-3 sm:static sm:mx-0 sm:border-0 sm:p-0">
        <Button type="submit" className="min-h-11" data-testid="open-event-save" disabled={saving || cancelled}>
          {t(saving ? 'open_events.club.setup.saving' : 'open_events.club.setup.save')}
        </Button>
        <Button asChild variant="outline" className="min-h-11">
          <Link href={CLUB_OPEN_EVENTS_HREF}>{t('open_events.club.actions.cancel')}</Link>
        </Button>
      </div>
    </form>
  )
}

function OpenEventSetup({ clubEventId }: { clubEventId: string }) {
  const t = useClubVocabularyT(useT(), apiCall)
  const query = useOpenEvent(clubEventId)
  const reload = React.useCallback(() => {
    dismissRecordConflict()
    void query.refetch()
  }, [query])
  const back = (
    <Link
      href={CLUB_OPEN_EVENTS_HREF}
      className="text-primary focus-visible:ring-ring inline-flex min-h-11 items-center self-start rounded-md underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:outline-none"
      data-testid="open-event-back"
    >
      {t('open_events.club.setup.back')}
    </Link>
  )

  let body: React.ReactNode
  if (!query.data && query.isFetching) {
    body = <MemberSkeleton shape="rows" label={t('open_events.club.loading')} />
  } else if (!query.data) {
    body = (
      <ErrorMessage
        label={t('open_events.club.errors.detail')}
        action={
          <Button type="button" variant="outline" className="min-h-11" onClick={() => void query.refetch()}>
            {t('open_events.club.actions.retry')}
          </Button>
        }
      />
    )
  } else if (query.data.status === 'not_found') {
    body = (
      <section className="flex flex-col gap-2" data-testid="open-event-not-found">
        <h1 className="text-xl font-semibold">{t('open_events.club.setup.notFoundTitle')}</h1>
        <p className="text-muted-foreground">{t('open_events.errors.open_event_not_found')}</p>
      </section>
    )
  } else {
    body = <SetupForm clubEventId={clubEventId} detail={query.data.detail} reload={reload} />
  }

  return (
    <div className="flex flex-col gap-4" aria-busy={query.isFetching}>
      {back}
      {body}
    </div>
  )
}

export function OpenEventSetupPage({ clubEventId }: { clubEventId: string }) {
  return (
    <OpenEventsClubFrame skeleton="fields">{() => <OpenEventSetup clubEventId={clubEventId} />}</OpenEventsClubFrame>
  )
}
