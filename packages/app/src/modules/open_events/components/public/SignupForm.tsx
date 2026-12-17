'use client'
// `/p/[clubSlug]/events/[eventSlug]/signup` — the sign-up form of an open event (open tournaments spec P-OE2, BR-OE1,
// BR-OE2, DD-OE10, REQ-OE03…REQ-OE05; #1112). Two steps that keep their state when going back:
// 1. the category: radio cards with the kind, the birth years, the fees and "full — waiting list" (no counts);
// 2. the fields of BR-OE1 (a team) or BR-OE2 (a child, signed up by a parent or guardian), the fee tier claim
//    (standard; partner club with the club picked from the event's partner list; for a child also "member of the
//    club"), the note ("Do not write health information"), the event's rules link and the information on data
//    processing (the event's text or the built-in default) and the two acknowledgements.
// Each step is checked with `entrySubmitSchema`, the schema the server applies, plus the category's birth years and the
// partner club check of `lib/fees.ts`. A refused field (422) brings the reader back to the step that holds it; a
// business refusal shows the server's own text. The honeypot `website` is hidden from people and assistive technology.
// Sent: "Check your e-mail — the link is valid for one hour" with "Send again". States: loading, error with retry,
// sign-up closed (with the way back to the event page), too many attempts (with the wait), network error (retry).
import * as React from 'react'
import Link from 'next/link'
import { Alert, AlertDescription, AlertTitle } from '@open-mercato/ui/primitives/alert'
import { Button } from '@open-mercato/ui/primitives/button'
import { Input } from '@open-mercato/ui/primitives/input'
import { Label } from '@open-mercato/ui/primitives/label'
import { Textarea } from '@open-mercato/ui/primitives/textarea'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { StatusTag, VocabularyScope, privacyPolicyHref, useVocabularyT } from '@vereino/ui'
import { entrySubmitSchema } from '../../data/validators'
import { ENTRY_LIMITS } from '../../lib/entries'
import { feeForTier, tierClaimProblem, type FeeTier } from '../../lib/fees'
import { publicEventPath } from '../../lib/paths'
import { birthYearsLabel, eventDatesLabel, instantDateTimeLabel, moneyLabel } from '../club/open-events-client'
import {
  PUBLIC_LINK_CLASS,
  PublicOpenEventError,
  PublicOpenEventFrame,
  PublicOpenEventLoading,
  PublicOpenEventNotice,
  tooManyText,
} from './PublicOpenEventFrame'
import {
  resendConfirmation,
  submitEntry,
  usePublicClub,
  usePublicForm,
  type EntryBody,
  type PublicForm,
  type PublicFormCategory,
  type PublicOpenEventClub,
  type UniformOutcome,
} from './public-client'

type Step = 1 | 2

type Draft = {
  categoryId: string
  teamName: string
  clubName: string
  playersCount: string
  childFirstName: string
  childLastName: string
  birthYear: string
  childClubName: string
  contactFirstName: string
  contactLastName: string
  email: string
  phone: string
  guardianStatement: boolean
  feeTierClaim: FeeTier
  partnerClubId: string
  note: string
  rulesAccepted: boolean
  privacyAcknowledged: boolean
  website: string
}

const EMPTY_DRAFT: Draft = {
  categoryId: '',
  teamName: '',
  clubName: '',
  playersCount: '',
  childFirstName: '',
  childLastName: '',
  birthYear: '',
  childClubName: '',
  contactFirstName: '',
  contactLastName: '',
  email: '',
  phone: '',
  guardianStatement: false,
  feeTierClaim: 'standard',
  partnerClubId: '',
  note: '',
  rulesAccepted: false,
  privacyAcknowledged: false,
  website: '',
}

type Field = Exclude<keyof Draft, 'website'>

const STEP_FIELDS: Record<Step, readonly Field[]> = {
  1: ['categoryId'],
  2: [
    'teamName',
    'clubName',
    'playersCount',
    'childFirstName',
    'childLastName',
    'birthYear',
    'childClubName',
    'contactFirstName',
    'contactLastName',
    'email',
    'phone',
    'guardianStatement',
    'feeTierClaim',
    'partnerClubId',
    'note',
    'rulesAccepted',
    'privacyAcknowledged',
  ],
}

const ALL_FIELDS: readonly Field[] = [...STEP_FIELDS[1], ...STEP_FIELDS[2]]

/** The field a schema path or an API field path stands for (`teamName`, `phone`, …). */
function fieldOf(path: string): Field | null {
  const name = path.split('.')[0] ?? ''
  if (name === 'kind') return 'categoryId'
  return ALL_FIELDS.find((field) => field === name) ?? null
}

const stepOf = (field: Field): Step => (STEP_FIELDS[1].includes(field) ? 1 : 2)

/** What to say at a field: a key under `open_events.public.signup.errors.field` (with parameters) or the server's text. */
type FieldMessage = { key: string; params?: Record<string, string | number> } | { text: string }

type Errors = Partial<Record<Field, FieldMessage>>

const keyed = (key: string, params?: Record<string, string | number>): FieldMessage => ({ key, params })

/** A whole number from the form's text, or NaN (the schema refuses it). */
const wholeNumber = (value: string): number => (/^\d+$/.test(value.trim()) ? Number(value.trim()) : Number.NaN)

function bodyOf(draft: Draft, category: PublicFormCategory | null, locale: string): EntryBody {
  const common = {
    categoryId: draft.categoryId,
    contactFirstName: draft.contactFirstName,
    contactLastName: draft.contactLastName,
    email: draft.email,
    phone: draft.phone,
    feeTierClaim: draft.feeTierClaim,
    partnerClubId: draft.feeTierClaim === 'partner' && draft.partnerClubId ? draft.partnerClubId : null,
    note: draft.note.trim() ? draft.note : null,
    rulesAccepted: draft.rulesAccepted,
    privacyAcknowledged: draft.privacyAcknowledged,
    website: draft.website,
    locale,
  }
  if (category?.kind === 'individual') {
    return {
      ...common,
      kind: 'individual',
      childFirstName: draft.childFirstName,
      childLastName: draft.childLastName,
      birthYear: wholeNumber(draft.birthYear),
      childClubName: draft.childClubName.trim() ? draft.childClubName : null,
      guardianStatement: draft.guardianStatement,
    }
  }
  return {
    ...common,
    kind: 'team',
    teamName: draft.teamName,
    clubName: draft.clubName,
    playersCount: wholeNumber(draft.playersCount),
  }
}

/** Every field to fix: the server's schema, then the category's birth years and the partner club of the claim. */
function validate(draft: Draft, form: PublicForm, locale: string): Errors {
  const errors: Errors = {}
  const category = form.categories.find((entry) => entry.id === draft.categoryId) ?? null
  if (!category) {
    errors.categoryId = keyed('categoryId')
    return errors
  }
  const parsed = entrySubmitSchema.safeParse(bodyOf(draft, category, locale))
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const field = fieldOf(issue.path.map(String).join('.'))
      if (field && !errors[field]) errors[field] = keyed(field)
    }
  }
  if (category.kind === 'individual' && !errors.birthYear) {
    const year = wholeNumber(draft.birthYear)
    if (year < category.birthYearFrom || year > category.birthYearTo) {
      errors.birthYear = keyed('birthYearRange', {
        years: birthYearsLabel(category.birthYearFrom, category.birthYearTo),
      })
    }
  }
  const claimProblem = tierClaimProblem(
    category.kind,
    { tier: draft.feeTierClaim, partnerClubId: bodyOf(draft, category, locale).partnerClubId },
    form.partnerClubs.map((club) => club.id),
  )
  if (claimProblem === 'partner_club_invalid') errors.partnerClubId = keyed('partnerClubId')
  else if (claimProblem === 'fee_tier_invalid') errors.feeTierClaim = keyed('feeTierClaim')
  return errors
}

const pick = (errors: Errors, fields: readonly Field[]): Errors =>
  Object.fromEntries(fields.filter((field) => errors[field]).map((field) => [field, errors[field]]))

const firstStep = (errors: Errors): Step | null => {
  const fields = Object.keys(errors) as Field[]
  if (fields.length === 0) return null
  return fields.some((field) => stepOf(field) === 1) ? 1 : 2
}

const INPUT_CLASS = 'min-h-11'
const SELECT_CLASS =
  'border-input bg-background text-foreground focus-visible:ring-ring min-h-11 w-full rounded-md border px-3 text-sm focus-visible:ring-2 focus-visible:outline-none'
const CHECK_CLASS = 'accent-primary mt-0.5 size-5 shrink-0'
const OPTION_CLASS =
  'has-checked:border-primary has-focus-visible:ring-ring flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border p-3 has-focus-visible:ring-2'

const errorId = (field: Field) => `open-event-signup-error-${field}`

function FieldError({ field, errors }: { field: Field; errors: Errors }) {
  const t = useVocabularyT(useT())
  const message = errors[field]
  if (!message) return null
  return (
    <p
      id={errorId(field)}
      className="text-destructive text-sm"
      role="alert"
      data-testid={`open-event-signup-field-error-${field}`}
    >
      {'text' in message ? message.text : t(`open_events.public.signup.errors.field.${message.key}`, message.params)}
    </p>
  )
}

const invalidProps = (field: Field, errors: Errors) =>
  errors[field] ? { 'aria-invalid': true as const, 'aria-describedby': errorId(field) } : {}

type TextFieldName =
  | 'teamName'
  | 'clubName'
  | 'playersCount'
  | 'childFirstName'
  | 'childLastName'
  | 'birthYear'
  | 'childClubName'
  | 'contactFirstName'
  | 'contactLastName'
  | 'email'
  | 'phone'

function TextField({
  field,
  label,
  draft,
  errors,
  onChange,
  type = 'text',
  autoComplete,
  maxLength,
  hint,
  inputMode,
  min,
  max,
  optional = false,
}: {
  field: TextFieldName
  label: string
  draft: Draft
  errors: Errors
  onChange: (field: keyof Draft, value: string) => void
  type?: string
  autoComplete?: string
  maxLength?: number
  hint?: string
  inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode']
  min?: number
  max?: number
  optional?: boolean
}) {
  const id = `open-event-signup-${field}`
  const hintId = `${id}-hint`
  const describedBy = [hint ? hintId : null, errors[field] ? errorId(field) : null].filter(Boolean).join(' ')
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        name={field}
        type={type}
        value={draft[field]}
        autoComplete={autoComplete}
        maxLength={maxLength}
        inputMode={inputMode}
        min={min}
        max={max}
        required={!optional}
        className={INPUT_CLASS}
        data-testid={id}
        aria-invalid={errors[field] ? true : undefined}
        aria-describedby={describedBy || undefined}
        onChange={(event) => {
          onChange(field, event.target.value)
        }}
      />
      {hint ? (
        <p id={hintId} className="text-muted-foreground text-xs">
          {hint}
        </p>
      ) : null}
      <FieldError field={field} errors={errors} />
    </div>
  )
}

function CheckField({
  field,
  label,
  draft,
  errors,
  onToggle,
  children,
}: {
  field: 'guardianStatement' | 'rulesAccepted' | 'privacyAcknowledged'
  label: string
  draft: Draft
  errors: Errors
  onToggle: (field: keyof Draft, value: boolean) => void
  children?: React.ReactNode
}) {
  const id = `open-event-signup-${field}`
  return (
    <div className="flex flex-col gap-1">
      <div className="flex min-h-11 items-start gap-3">
        <input
          id={id}
          name={field}
          type="checkbox"
          className={CHECK_CLASS}
          checked={draft[field]}
          data-testid={id}
          {...invalidProps(field, errors)}
          onChange={(event) => {
            onToggle(field, event.target.checked)
          }}
        />
        {/* The label fills the 44 px row, so a tap anywhere beside the checkbox toggles it (R05.1, #1311). */}
        <Label htmlFor={id} className="flex-1 items-start self-stretch leading-snug">
          {label}
        </Label>
      </div>
      {children}
      <FieldError field={field} errors={errors} />
    </div>
  )
}

/** The fees of a category: the standard fee, then the member and partner fees it has. */
function feeText(
  category: PublicFormCategory,
  locale: string,
  t: (key: string, params?: Record<string, string | number>) => string,
) {
  const money = (minor: number) => moneyLabel(minor, category.currency, locale)
  const extras = [
    category.feeMember !== null ? t('open_events.public.memberFee', { fee: money(category.feeMember) }) : null,
    category.feePartner !== null ? t('open_events.public.partnerFee', { fee: money(category.feePartner) }) : null,
  ].filter((entry): entry is string => entry !== null)
  return extras.length > 0 ? `${money(category.feeStandard)} (${extras.join(', ')})` : money(category.feeStandard)
}

function CategoryOption({
  category,
  checked,
  onChoose,
}: {
  category: PublicFormCategory
  checked: boolean
  onChoose: (id: string) => void
}) {
  const t = useVocabularyT(useT())
  const locale = useLocale()
  const id = `open-event-signup-category-${category.id}`
  return (
    <li>
      <label
        htmlFor={id}
        className={OPTION_CLASS}
        data-testid="open-event-signup-category"
        data-category-id={category.id}
        data-full={category.full ? 'true' : 'false'}
      >
        <input
          id={id}
          type="radio"
          name="categoryId"
          value={category.id}
          className={CHECK_CLASS}
          checked={checked}
          onChange={() => {
            onChoose(category.id)
          }}
        />
        <span className="flex min-w-0 flex-col gap-1">
          <span className="font-medium break-words">{category.name}</span>
          <span className="text-muted-foreground text-sm">
            {[
              t(`open_events.public.kind.${category.kind}`),
              t('open_events.public.birthYears', {
                years: birthYearsLabel(category.birthYearFrom, category.birthYearTo),
              }),
            ].join(' · ')}
          </span>
          <span className="text-sm">{feeText(category, locale, t)}</span>
          {category.full ? (
            <span className="flex flex-wrap gap-1">
              <StatusTag status="warning">{t('open_events.public.signup.category.full')}</StatusTag>
            </span>
          ) : null}
        </span>
      </label>
    </li>
  )
}

/** The parts of the default information text on data processing (when the event has none). */
const DEFAULT_INFO_PARTS = ['controller', 'purpose', 'basis', 'retention', 'rights', 'contact'] as const

function InformationText({ form, club }: { form: PublicForm; club: PublicOpenEventClub | null }) {
  const t = useVocabularyT(useT())
  const privacy = privacyPolicyHref(form.club.slug, club?.links.privacyPolicy ?? null)
  return (
    <details className="text-sm" data-testid="open-event-signup-information">
      <summary className="min-h-11 cursor-pointer py-2 underline underline-offset-4 sm:min-h-6">
        {t('open_events.public.signup.consents.showInformation')}
      </summary>
      <div
        className="bg-muted/50 mt-2 flex flex-col gap-2 rounded-md border p-3"
        data-testid="open-event-signup-information-text"
      >
        {form.informationText ? (
          <p className="max-w-prose whitespace-pre-line">{form.informationText}</p>
        ) : (
          DEFAULT_INFO_PARTS.map((part) => (
            <p key={part} className="max-w-prose">
              {t(`open_events.public.signup.information.${part}`, { club: form.club.name })}
            </p>
          ))
        )}
        <a
          className={PUBLIC_LINK_CLASS}
          href={privacy.href}
          target="_blank"
          rel="noopener noreferrer"
          data-testid="open-event-signup-privacy-policy"
        >
          {t('open_events.public.signup.information.policy')}
        </a>
      </div>
    </details>
  )
}

function FeeTierField({
  form,
  category,
  draft,
  errors,
  onChange,
}: {
  form: PublicForm
  category: PublicFormCategory
  draft: Draft
  errors: Errors
  onChange: (field: keyof Draft, value: string) => void
}) {
  const t = useVocabularyT(useT())
  const locale = useLocale()
  const tiers: FeeTier[] = ['standard']
  if (category.kind === 'individual') tiers.push('member')
  if (form.partnerClubs.length > 0) tiers.push('partner')
  if (tiers.length === 1) return null
  const fee = (tier: FeeTier) => moneyLabel(feeForTier(category, tier), category.currency, locale)
  const kind = category.kind
  return (
    <div className="flex flex-col gap-3">
      <fieldset className="flex flex-col gap-2" {...invalidProps('feeTierClaim', errors)}>
        <legend className="mb-1 text-sm font-medium">{t('open_events.public.signup.fee.legend')}</legend>
        {tiers.map((tier) => (
          <label
            key={tier}
            htmlFor={`open-event-signup-tier-${tier}`}
            className={OPTION_CLASS}
            data-testid={`open-event-signup-tier-${tier}`}
          >
            <input
              id={`open-event-signup-tier-${tier}`}
              type="radio"
              name="feeTierClaim"
              value={tier}
              className={CHECK_CLASS}
              checked={draft.feeTierClaim === tier}
              onChange={() => {
                onChange('feeTierClaim', tier)
              }}
            />
            <span className="flex min-w-0 flex-col gap-1 font-medium">
              {t(`open_events.public.signup.fee.${tier}.${kind}`, { club: form.club.name })}
              <span className="text-muted-foreground text-sm font-normal">{fee(tier)}</span>
            </span>
          </label>
        ))}
        <p className="text-muted-foreground text-xs">{t('open_events.public.signup.fee.hint')}</p>
        <FieldError field="feeTierClaim" errors={errors} />
      </fieldset>
      {draft.feeTierClaim === 'partner' ? (
        <div className="flex flex-col gap-1">
          <Label htmlFor="open-event-signup-partnerClubId">{t('open_events.public.signup.fields.partnerClubId')}</Label>
          <select
            id="open-event-signup-partnerClubId"
            name="partnerClubId"
            className={SELECT_CLASS}
            value={draft.partnerClubId}
            required
            data-testid="open-event-signup-partnerClubId"
            {...invalidProps('partnerClubId', errors)}
            onChange={(event) => {
              onChange('partnerClubId', event.target.value)
            }}
          >
            <option value="">{t('open_events.public.signup.fields.partnerClubChoose')}</option>
            {form.partnerClubs.map((club) => (
              <option key={club.id} value={club.id}>
                {club.name}
              </option>
            ))}
          </select>
          <FieldError field="partnerClubId" errors={errors} />
        </div>
      ) : null}
    </div>
  )
}

function SentView({ clubSlug, email }: { clubSlug: string; email: string }) {
  const t = useVocabularyT(useT())
  const [pending, setPending] = React.useState(false)
  const [outcome, setOutcome] = React.useState<UniformOutcome | { status: 'network' } | null>(null)
  const again = async () => {
    setPending(true)
    try {
      setOutcome(await resendConfirmation(clubSlug, email))
    } catch {
      setOutcome({ status: 'network' })
    } finally {
      setPending(false)
    }
  }
  return (
    <section
      className="flex flex-col gap-4"
      aria-labelledby="open-event-signup-sent-title"
      data-testid="open-event-signup-sent"
    >
      <Alert style="light" status="success">
        <AlertTitle id="open-event-signup-sent-title">{t('open_events.public.signup.sent.title')}</AlertTitle>
        <AlertDescription>{t('open_events.public.signup.sent.text', { email: email.trim() })}</AlertDescription>
      </Alert>
      <p className="text-muted-foreground max-w-prose text-sm">{t('open_events.public.signup.sent.spam')}</p>
      <div className="flex flex-col items-start gap-2" aria-live="polite">
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={pending}
          data-testid="open-event-signup-send-again"
          onClick={() => void again()}
        >
          {pending ? t('open_events.public.signup.actions.sending') : t('open_events.public.signup.sent.again')}
        </Button>
        {outcome?.status === 'sent' ? (
          <p className="text-sm" data-testid="open-event-signup-sent-again">
            {t('open_events.public.signup.sent.againDone')}
          </p>
        ) : null}
        {outcome?.status === 'too_many' ? (
          <p className="text-destructive text-sm" role="alert" data-testid="open-event-signup-too-many">
            {tooManyText(t, outcome.retryAfter)}
          </p>
        ) : null}
        {outcome?.status === 'failed' || outcome?.status === 'network' ? (
          <p className="text-destructive text-sm" role="alert" data-testid="open-event-signup-send-again-failed">
            {t('open_events.public.signup.errors.failed')}
          </p>
        ) : null}
      </div>
    </section>
  )
}

function ClosedNotice({ clubSlug, eventSlug }: { clubSlug: string; eventSlug: string }) {
  const t = useVocabularyT(useT())
  return (
    <PublicOpenEventNotice
      title={t('open_events.public.signup.closed.title')}
      message={t('open_events.public.signup.closed.message')}
      testId="open-event-signup-closed"
    >
      <p>
        <Link
          href={publicEventPath(clubSlug, eventSlug)}
          className={PUBLIC_LINK_CLASS}
          data-testid="open-event-signup-closed-event"
        >
          {t('open_events.public.signup.closed.back')}
        </Link>
      </p>
    </PublicOpenEventNotice>
  )
}

type Problem =
  | { kind: 'tooMany'; retryAfter: number | null }
  | { kind: 'network' }
  | { kind: 'failed' }
  | { kind: 'refused'; message: string | null }

/** The field a business refusal of the server belongs to. */
const CODE_FIELDS: Record<string, Field> = {
  birth_year_out_of_range: 'birthYear',
  category_invalid: 'categoryId',
  entry_kind_mismatch: 'categoryId',
  fee_tier_invalid: 'feeTierClaim',
  partner_club_invalid: 'partnerClubId',
}

function Form({
  clubSlug,
  eventSlug,
  form,
  club,
  onClosed,
  onCategoriesChanged,
}: {
  clubSlug: string
  eventSlug: string
  form: PublicForm
  club: PublicOpenEventClub | null
  onClosed: () => void
  onCategoriesChanged: () => void
}) {
  const t = useVocabularyT(useT())
  const locale = useLocale()
  const [draft, setDraft] = React.useState<Draft>(() => ({
    ...EMPTY_DRAFT,
    categoryId: form.categories.length === 1 ? (form.categories[0]?.id ?? '') : '',
  }))
  const [step, setStep] = React.useState<Step>(1)
  const [errors, setErrors] = React.useState<Errors>({})
  const [problem, setProblem] = React.useState<Problem | null>(null)
  const [pending, setPending] = React.useState(false)
  const [sent, setSent] = React.useState(false)
  const headingRef = React.useRef<HTMLHeadingElement>(null)
  const moved = React.useRef(false)

  React.useEffect(() => {
    // Focus follows the step (not on the first render), so a screen reader hears the new step's heading.
    if (!moved.current) return
    headingRef.current?.focus()
  }, [step, sent])

  const category = form.categories.find((entry) => entry.id === draft.categoryId) ?? null

  const goTo = (next: Step) => {
    moved.current = true
    setStep(next)
  }

  const clearError = (field: keyof Draft) => {
    if (field === 'website') return
    setErrors((current) => {
      if (!current[field]) return current
      return Object.fromEntries(Object.entries(current).filter(([name]) => name !== field))
    })
  }
  const onChange = (field: keyof Draft, value: string) => {
    setDraft((current) => {
      const next = { ...current, [field]: value }
      // A team claims no "member" fee: a change of category to a team falls back to the standard fee.
      if (field === 'categoryId') {
        const chosen = form.categories.find((entry) => entry.id === value)
        if (chosen?.kind === 'team' && current.feeTierClaim === 'member') next.feeTierClaim = 'standard'
      }
      return next
    })
    clearError(field)
    if (field === 'feeTierClaim') clearError('partnerClubId')
  }
  const onToggle = (field: keyof Draft, value: boolean) => {
    setDraft((current) => ({ ...current, [field]: value }))
    clearError(field)
  }

  const next = () => {
    const stepErrors = pick(validate(draft, form, locale), STEP_FIELDS[1])
    setErrors(stepErrors)
    if (Object.keys(stepErrors).length > 0) return
    setProblem(null)
    goTo(2)
  }

  const submit = async () => {
    const all = validate(draft, form, locale)
    const first = firstStep(all)
    if (first !== null) {
      setErrors(pick(all, STEP_FIELDS[first]))
      if (first !== step) goTo(first)
      return
    }
    setProblem(null)
    setPending(true)
    try {
      const outcome = await submitEntry(clubSlug, eventSlug, bodyOf(draft, category, locale))
      if (outcome.status === 'sent') {
        moved.current = true
        setSent(true)
      } else if (outcome.status === 'closed') {
        onClosed()
      } else if (outcome.status === 'invalid') {
        const refused: Errors = {}
        for (const name of outcome.fields) {
          const field = fieldOf(name)
          if (field && !refused[field]) refused[field] = keyed(field)
        }
        const codeField = outcome.code ? CODE_FIELDS[outcome.code] : undefined
        if (codeField) {
          refused[codeField] = outcome.message ? { text: outcome.message } : keyed(codeField)
          if (codeField === 'categoryId') onCategoriesChanged()
        }
        const at = firstStep(refused)
        if (at === null) {
          setProblem({ kind: 'refused', message: outcome.message })
        } else {
          setErrors(pick(refused, STEP_FIELDS[at]))
          if (at !== step) goTo(at)
        }
      } else if (outcome.status === 'too_many') {
        setProblem({ kind: 'tooMany', retryAfter: outcome.retryAfter })
      } else {
        setProblem({ kind: 'failed' })
      }
    } catch {
      setProblem({ kind: 'network' })
    } finally {
      setPending(false)
    }
  }

  const title = t('open_events.public.signup.title', { event: form.event.name })
  const dates = eventDatesLabel(form.event.startsAt, form.event.endsAt, locale, form.timeZone)
  const deadline = instantDateTimeLabel(form.signupClosesAt, locale, form.timeZone)

  const header = (
    <div className="flex flex-col gap-1">
      <h1
        id="open-event-signup-title"
        ref={sent ? headingRef : undefined}
        tabIndex={sent ? -1 : undefined}
        className="text-2xl font-semibold break-words outline-none"
      >
        {title}
      </h1>
      {dates ? <p className="text-muted-foreground text-sm">{dates}</p> : null}
      {deadline && !sent ? (
        <p className="text-sm font-medium" data-testid="open-event-signup-deadline">
          {t('open_events.public.until', { date: deadline })}
        </p>
      ) : null}
    </div>
  )

  if (sent) {
    return (
      <div className="flex flex-col gap-4">
        {header}
        <SentView clubSlug={clubSlug} email={draft.email} />
      </div>
    )
  }

  const team = category?.kind !== 'individual'
  const problemText =
    problem?.kind === 'tooMany'
      ? tooManyText(t, problem.retryAfter)
      : problem?.kind === 'network'
        ? t('open_events.public.signup.errors.network')
        : problem?.kind === 'refused' && problem.message
          ? problem.message
          : t('open_events.public.signup.errors.failed')

  return (
    <form
      className="flex flex-col gap-5"
      noValidate
      data-testid="open-event-signup-form"
      data-step={step}
      aria-labelledby="open-event-signup-title"
      onSubmit={(event) => {
        event.preventDefault()
        if (step === 2) void submit()
        else next()
      }}
    >
      {header}
      <p>
        <Link
          href={publicEventPath(clubSlug, eventSlug)}
          className={PUBLIC_LINK_CLASS}
          data-testid="open-event-signup-event-link"
        >
          {t('open_events.public.signup.backToEvent')}
        </Link>
      </p>
      <p className="text-muted-foreground text-sm" data-testid="open-event-signup-step-counter">
        {t('open_events.public.signup.stepOf', { step, total: 2 })}
      </p>

      <section
        className="flex flex-col gap-4"
        data-testid={`open-event-signup-step-${String(step)}`}
        aria-labelledby="open-event-signup-step-title"
      >
        <h2
          id="open-event-signup-step-title"
          ref={headingRef}
          tabIndex={-1}
          className="text-lg font-semibold outline-none"
        >
          {t(`open_events.public.signup.step${String(step)}.title`)}
        </h2>

        {step === 1 ? (
          <fieldset className="flex flex-col gap-2" {...invalidProps('categoryId', errors)}>
            <legend className="sr-only">{t('open_events.public.signup.step1.legend')}</legend>
            <ul className="flex flex-col gap-2">
              {form.categories.map((entry) => (
                <CategoryOption
                  key={entry.id}
                  category={entry}
                  checked={draft.categoryId === entry.id}
                  onChoose={(id) => {
                    onChange('categoryId', id)
                  }}
                />
              ))}
            </ul>
            {category?.full ? (
              <p className="text-status-warning-text text-sm" role="status" data-testid="open-event-signup-full-note">
                {t('open_events.public.signup.category.fullNote')}
              </p>
            ) : null}
            <FieldError field="categoryId" errors={errors} />
          </fieldset>
        ) : null}

        {step === 2 && category ? (
          <>
            <p className="text-sm" data-testid="open-event-signup-chosen-category">
              {t('open_events.public.signup.chosenCategory', { category: category.name })}
            </p>
            {team ? (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <TextField
                  field="teamName"
                  label={t('open_events.public.signup.fields.teamName')}
                  draft={draft}
                  errors={errors}
                  onChange={onChange}
                  autoComplete="off"
                  maxLength={ENTRY_LIMITS.teamName}
                />
                <TextField
                  field="clubName"
                  label={t('open_events.public.signup.fields.clubName')}
                  draft={draft}
                  errors={errors}
                  onChange={onChange}
                  autoComplete="organization"
                  maxLength={ENTRY_LIMITS.clubName}
                />
                <TextField
                  field="playersCount"
                  label={t('open_events.public.signup.fields.playersCount')}
                  draft={draft}
                  errors={errors}
                  onChange={onChange}
                  type="number"
                  inputMode="numeric"
                  min={ENTRY_LIMITS.playersMin}
                  max={ENTRY_LIMITS.playersMax}
                  hint={t('open_events.public.signup.fields.playersCountHint', {
                    min: ENTRY_LIMITS.playersMin,
                    max: ENTRY_LIMITS.playersMax,
                  })}
                />
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <TextField
                  field="childFirstName"
                  label={t('open_events.public.signup.fields.childFirstName')}
                  draft={draft}
                  errors={errors}
                  onChange={onChange}
                  autoComplete="off"
                  maxLength={ENTRY_LIMITS.name}
                />
                <TextField
                  field="childLastName"
                  label={t('open_events.public.signup.fields.childLastName')}
                  draft={draft}
                  errors={errors}
                  onChange={onChange}
                  autoComplete="off"
                  maxLength={ENTRY_LIMITS.name}
                />
                <TextField
                  field="birthYear"
                  label={t('open_events.public.signup.fields.birthYear')}
                  draft={draft}
                  errors={errors}
                  onChange={onChange}
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={4}
                  hint={t('open_events.public.signup.fields.birthYearHint', {
                    years: birthYearsLabel(category.birthYearFrom, category.birthYearTo),
                  })}
                />
                <TextField
                  field="childClubName"
                  label={t('open_events.public.signup.fields.childClubName')}
                  draft={draft}
                  errors={errors}
                  onChange={onChange}
                  autoComplete="off"
                  maxLength={ENTRY_LIMITS.clubName}
                  optional
                />
              </div>
            )}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <TextField
                field="contactFirstName"
                label={t(
                  team
                    ? 'open_events.public.signup.fields.contactFirstName'
                    : 'open_events.public.signup.fields.guardianFirstName',
                )}
                draft={draft}
                errors={errors}
                onChange={onChange}
                autoComplete="given-name"
                maxLength={ENTRY_LIMITS.name}
              />
              <TextField
                field="contactLastName"
                label={t(
                  team
                    ? 'open_events.public.signup.fields.contactLastName'
                    : 'open_events.public.signup.fields.guardianLastName',
                )}
                draft={draft}
                errors={errors}
                onChange={onChange}
                autoComplete="family-name"
                maxLength={ENTRY_LIMITS.name}
              />
              <TextField
                field="email"
                label={t('open_events.public.signup.fields.email')}
                draft={draft}
                errors={errors}
                onChange={onChange}
                type="email"
                autoComplete="email"
                inputMode="email"
                maxLength={ENTRY_LIMITS.email}
              />
              <TextField
                field="phone"
                label={t('open_events.public.signup.fields.phone')}
                draft={draft}
                errors={errors}
                onChange={onChange}
                type="tel"
                autoComplete="tel"
                inputMode="tel"
                maxLength={40}
                hint={t('open_events.public.signup.fields.phoneHint')}
              />
            </div>
            {!team ? (
              <CheckField
                field="guardianStatement"
                label={t('open_events.public.signup.fields.guardianStatement')}
                draft={draft}
                errors={errors}
                onToggle={onToggle}
              />
            ) : null}

            <FeeTierField form={form} category={category} draft={draft} errors={errors} onChange={onChange} />

            <div className="flex flex-col gap-1">
              <Label htmlFor="open-event-signup-note">{t('open_events.public.signup.fields.note')}</Label>
              <Textarea
                id="open-event-signup-note"
                name="note"
                rows={3}
                maxLength={ENTRY_LIMITS.note}
                value={draft.note}
                data-testid="open-event-signup-note"
                aria-invalid={errors.note ? true : undefined}
                aria-describedby={
                  errors.note ? `open-event-signup-note-hint ${errorId('note')}` : 'open-event-signup-note-hint'
                }
                onChange={(event) => {
                  onChange('note', event.target.value)
                }}
              />
              <p id="open-event-signup-note-hint" className="text-muted-foreground flex justify-between gap-2 text-xs">
                <span>{t('open_events.public.signup.fields.noteHint')}</span>
                <span aria-hidden="true">
                  {draft.note.length}/{ENTRY_LIMITS.note}
                </span>
              </p>
              <FieldError field="note" errors={errors} />
            </div>

            <CheckField
              field="rulesAccepted"
              label={t('open_events.public.signup.consents.rules')}
              draft={draft}
              errors={errors}
              onToggle={onToggle}
            >
              {form.rulesUrl ? (
                <a
                  className={`${PUBLIC_LINK_CLASS} ps-8 text-sm`}
                  href={form.rulesUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="open-event-signup-rules-link"
                >
                  {t('open_events.public.signup.consents.rulesLink')}
                </a>
              ) : null}
            </CheckField>
            <CheckField
              field="privacyAcknowledged"
              label={t('open_events.public.signup.consents.privacy')}
              draft={draft}
              errors={errors}
              onToggle={onToggle}
            >
              <div className="ps-8">
                <InformationText form={form} club={club} />
              </div>
            </CheckField>
          </>
        ) : null}
      </section>

      {/* The honeypot: hidden from people and assistive technology; a filled one is refused by the server. */}
      <div aria-hidden="true" className="sr-only">
        <label htmlFor="open-event-signup-website">{t('open_events.public.signup.honeypot')}</label>
        <input
          id="open-event-signup-website"
          name="website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={draft.website}
          onChange={(event) => {
            onChange('website', event.target.value)
          }}
        />
      </div>

      {problem ? (
        <div className="flex flex-col items-start gap-2" role="alert" data-testid="open-event-signup-problem">
          <p className="text-destructive text-sm">{problemText}</p>
          {problem.kind === 'network' ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={pending}
              data-testid="open-event-signup-retry"
              onClick={() => void submit()}
            >
              {t('open_events.public.signup.actions.retry')}
            </Button>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-wrap justify-between gap-2">
        {step > 1 ? (
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={pending}
            data-testid="open-event-signup-back"
            onClick={() => {
              setErrors({})
              setProblem(null)
              goTo(1)
            }}
          >
            {t('open_events.public.signup.actions.back')}
          </Button>
        ) : (
          <span />
        )}
        {step < 2 ? (
          <Button type="submit" className="min-h-11" data-testid="open-event-signup-next">
            {t('open_events.public.signup.actions.next')}
          </Button>
        ) : (
          <Button type="submit" className="min-h-11" disabled={pending} data-testid="open-event-signup-submit">
            {pending ? t('open_events.public.signup.actions.sending') : t('open_events.public.signup.actions.submit')}
          </Button>
        )}
      </div>
    </form>
  )
}

export function SignupForm({ clubSlug, eventSlug }: { clubSlug: string; eventSlug: string }) {
  const t = useT()
  const query = usePublicForm(clubSlug, eventSlug)
  const club = usePublicClub(clubSlug)
  // A submission refused with `signup_closed` closes the page even while the cached form still says open.
  const [closed, setClosed] = React.useState(false)
  const load = query.data
  const frameClub = club.data ?? null

  if (!load && query.isFetching) {
    return <PublicOpenEventLoading club={frameClub} label={t('open_events.public.signup.loading')} />
  }
  if (!load) return <PublicOpenEventError club={frameClub} onRetry={() => void query.refetch()} />
  if (load.status === 'closed' || closed || load.form.categories.length === 0) {
    return (
      <PublicOpenEventFrame club={frameClub}>
        <ClosedNotice clubSlug={clubSlug} eventSlug={eventSlug} />
      </PublicOpenEventFrame>
    )
  }
  return (
    <PublicOpenEventFrame club={frameClub}>
      {/* The form speaks the words of the event's section, or the club's (REQ-SV08, #1683). */}
      <VocabularyScope vocabulary={load.form.vocabulary ?? null}>
        <Form
          clubSlug={clubSlug}
          eventSlug={eventSlug}
          form={load.form}
          club={frameClub}
          onClosed={() => {
            setClosed(true)
          }}
          onCategoriesChanged={() => void query.refetch()}
        />
      </VocabularyScope>
    </PublicOpenEventFrame>
  )
}
