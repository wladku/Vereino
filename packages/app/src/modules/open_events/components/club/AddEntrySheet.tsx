'use client'
// "Add entry" (open tournaments spec M-OE3, REQ-OE09, BR-OE1, BR-OE2, Q-OE13; #1112): a team or player who rang in,
// added by the organiser on the phone. The same fields as the public form — the category, then a team's name, club and
// players count or a child's name, birth year and club, the contact, the claimed fee tier and the note — without the
// two acknowledgements, and with the required "The entrant agreed by phone". The entry is accepted at once and no
// e-mail goes out. A refusal stays in the sheet and marks the field the API named.
import * as React from 'react'
import { Alert, AlertDescription } from '@open-mercato/ui/primitives/alert'
import { Button } from '@open-mercato/ui/primitives/button'
import { Sheet, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@open-mercato/ui/primitives/sheet'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { SheetContent } from '@/components/ui/dialog'
import type { EntryFieldsInput } from '../../data/validators'
import { ENTRY_LIMITS, normalizePhone } from '../../lib/entries'
import { FIELD_CLASS } from './EntryParts'
import { addEntry, type EntryKind, type FeeTier } from './entries-client'

export type AddEntryCategory = {
  id: string
  name: string
  kind: EntryKind
  birthYearFrom: number | null
  birthYearTo: number | null
}

export type AddEntryPartnerClub = { id: string; name: string }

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
  feeTierClaim: FeeTier
  partnerClubId: string
  note: string
  agreedByPhone: boolean
}

type Problems = Partial<Record<keyof Draft | 'form', string>>

const EMPTY: Omit<Draft, 'categoryId'> = {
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
  feeTierClaim: 'standard',
  partnerClubId: '',
  note: '',
  agreedByPhone: false,
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** The problems the form finds itself, by field (translation keys). */
function localProblems(draft: Draft, kind: EntryKind | null): Problems {
  const problems: Problems = {}
  const required = 'open_events.entries.add.errors.required'
  if (!draft.categoryId || !kind) problems.categoryId = 'open_events.entries.add.errors.category'
  if (kind === 'team') {
    if (!draft.teamName.trim()) problems.teamName = required
    if (!draft.clubName.trim()) problems.clubName = required
    const players = Number(draft.playersCount)
    if (
      !/^\d+$/.test(draft.playersCount.trim()) ||
      players < ENTRY_LIMITS.playersMin ||
      players > ENTRY_LIMITS.playersMax
    ) {
      problems.playersCount = 'open_events.entries.add.errors.playersCount'
    }
  }
  if (kind === 'individual') {
    if (!draft.childFirstName.trim()) problems.childFirstName = required
    if (!draft.childLastName.trim()) problems.childLastName = required
    if (!/^\d{4}$/.test(draft.birthYear.trim())) problems.birthYear = 'open_events.entries.add.errors.birthYear'
  }
  if (!draft.contactFirstName.trim()) problems.contactFirstName = required
  if (!draft.contactLastName.trim()) problems.contactLastName = required
  if (!EMAIL_PATTERN.test(draft.email.trim())) problems.email = 'open_events.entries.add.errors.email'
  if (normalizePhone(draft.phone) === null) problems.phone = 'open_events.entries.add.errors.phone'
  if (draft.feeTierClaim === 'partner' && !draft.partnerClubId) {
    problems.partnerClubId = 'open_events.entries.add.errors.partnerClub'
  }
  if (!draft.agreedByPhone) problems.agreedByPhone = 'open_events.entries.add.errors.agreedByPhone'
  return problems
}

function entryOf(draft: Draft, kind: EntryKind): EntryFieldsInput {
  const base = {
    categoryId: draft.categoryId,
    contactFirstName: draft.contactFirstName.trim(),
    contactLastName: draft.contactLastName.trim(),
    email: draft.email.trim(),
    phone: draft.phone.trim(),
    feeTierClaim: draft.feeTierClaim,
    partnerClubId: draft.feeTierClaim === 'partner' ? draft.partnerClubId : null,
    note: draft.note.trim() || null,
  }
  if (kind === 'team') {
    return {
      kind: 'team',
      ...base,
      teamName: draft.teamName.trim(),
      clubName: draft.clubName.trim(),
      playersCount: Number(draft.playersCount),
    }
  }
  return {
    kind: 'individual',
    ...base,
    childFirstName: draft.childFirstName.trim(),
    childLastName: draft.childLastName.trim(),
    birthYear: Number(draft.birthYear),
    childClubName: draft.childClubName.trim() || null,
    // The organiser heard it on the phone together with the agreement (REQ-OE09): the same statement as the form's.
    guardianStatement: true,
  }
}

/** The field a refusal code belongs to; `form` for one about the whole entry. */
const CODE_FIELD: Readonly<Record<string, keyof Draft | 'form'>> = {
  category_invalid: 'categoryId',
  entry_kind_mismatch: 'categoryId',
  birth_year_out_of_range: 'birthYear',
  fee_tier_invalid: 'feeTierClaim',
  partner_club_invalid: 'partnerClubId',
}

const KNOWN_CODES = new Set([
  'category_invalid',
  'entry_kind_mismatch',
  'birth_year_out_of_range',
  'fee_tier_invalid',
  'partner_club_invalid',
  'event_cancelled',
  'event_ended',
  'entry_state_conflict',
  'event_entry_cap',
])

const DRAFT_FIELDS = new Set<string>([...Object.keys(EMPTY), 'categoryId'])

type FieldName = keyof Draft

export function AddEntrySheet({
  clubEventId,
  categories,
  partnerClubs,
  open,
  onOpenChange,
  onAdded,
}: {
  clubEventId: string
  categories: readonly AddEntryCategory[]
  partnerClubs: readonly AddEntryPartnerClub[]
  open: boolean
  onOpenChange: (open: boolean) => void
  onAdded: (id: string) => void
}) {
  const t = useT()
  const locale = useLocale()
  const id = React.useId()
  const [draft, setDraft] = React.useState<Draft>({ categoryId: categories.at(0)?.id ?? '', ...EMPTY })
  const [problems, setProblems] = React.useState<Problems>({})
  const [pending, setPending] = React.useState(false)
  const category = categories.find((item) => item.id === draft.categoryId) ?? null
  const kind = category?.kind ?? null

  const change = (patch: Partial<Draft>) => {
    setDraft((current) => ({ ...current, ...patch }))
    setProblems((current) => {
      const changed = new Set(Object.keys(patch))
      return Object.fromEntries(Object.entries(current).filter(([key]) => key !== 'form' && !changed.has(key)))
    })
  }

  const submit = async (event: React.SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (pending) return
    const found = localProblems(draft, kind)
    if (Object.keys(found).length > 0 || !kind) {
      setProblems(found)
      const first = Object.keys(found)[0]
      if (first) document.getElementById(`${id}-${first}`)?.focus()
      return
    }
    setPending(true)
    setProblems({})
    const outcome = await addEntry(clubEventId, entryOf(draft, kind), locale)
    setPending(false)
    if (outcome.status === 'ok') {
      onAdded(outcome.id)
      return
    }
    if (outcome.status === 'not_found') {
      setProblems({ form: 'open_events.errors.open_event_not_found' })
      return
    }
    if (outcome.status === 'invalid') {
      const next: Problems = {}
      const code = outcome.code
      const message = code && KNOWN_CODES.has(code) ? `open_events.entries.errors.${code}` : null
      const codeField = code ? CODE_FIELD[code] : undefined
      if (codeField && message) next[codeField] = message
      for (const field of outcome.fields) {
        if (DRAFT_FIELDS.has(field) && !next[field as FieldName]) {
          next[field as FieldName] = message ?? 'open_events.entries.add.errors.invalid'
        }
      }
      if (Object.keys(next).length === 0) next.form = message ?? 'open_events.entries.add.errors.invalid'
      setProblems(next)
      return
    }
    setProblems({ form: 'open_events.entries.errors.save' })
  }

  const field = (
    name: FieldName,
    label: string,
    input: (aria: {
      id: string
      name: string
      'aria-invalid': boolean | undefined
      'aria-describedby': string | undefined
    }) => React.ReactNode,
    hint?: string,
  ) => {
    const fieldId = `${id}-${name}`
    const problem = problems[name]
    const describedBy = [hint ? `${fieldId}-hint` : null, problem ? `${fieldId}-problem` : null]
      .filter(Boolean)
      .join(' ')
    return (
      <div className="flex flex-col gap-1">
        <label htmlFor={fieldId} className="text-sm font-medium">
          {label}
        </label>
        {input({
          id: fieldId,
          name,
          'aria-invalid': problem ? true : undefined,
          'aria-describedby': describedBy || undefined,
        })}
        {hint ? (
          <p id={`${fieldId}-hint`} className="text-muted-foreground text-xs">
            {hint}
          </p>
        ) : null}
        {problem ? (
          <p id={`${fieldId}-problem`} className="text-destructive text-sm">
            {t(problem)}
          </p>
        ) : null}
      </div>
    )
  }

  const text = (name: FieldName, label: string, options: { max?: number; type?: string; autoComplete?: string } = {}) =>
    field(name, label, (aria) => (
      <input
        {...aria}
        type={options.type ?? 'text'}
        autoComplete={options.autoComplete ?? 'off'}
        className={FIELD_CLASS}
        maxLength={options.max}
        value={String(draft[name])}
        disabled={pending}
        onChange={(event) => {
          change({ [name]: event.target.value })
        }}
      />
    ))

  const tiers: FeeTier[] = kind === 'individual' ? ['standard', 'member', 'partner'] : ['standard', 'partner']
  const availableTiers = tiers.filter((tier) => tier !== 'partner' || partnerClubs.length > 0)

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!pending) onOpenChange(next)
      }}
    >
      <SheetContent
        side="bottom"
        className="max-h-dvh rounded-t-xl"
        closeLabel={t('open_events.entries.actions.close')}
        data-testid="open-entry-add-sheet"
      >
        <SheetHeader>
          <SheetTitle>{t('open_events.entries.add.title')}</SheetTitle>
          <SheetDescription>{t('open_events.entries.add.help')}</SheetDescription>
        </SheetHeader>
        <form
          id={`${id}-form`}
          className="flex min-h-0 flex-col gap-4 overflow-y-auto px-4 pb-2"
          noValidate
          data-testid="open-entry-add-form"
          onSubmit={(event) => {
            void submit(event)
          }}
        >
          {field('categoryId', t('open_events.entries.add.category'), (aria) => (
            <select
              {...aria}
              className={FIELD_CLASS}
              value={draft.categoryId}
              disabled={pending}
              onChange={(event) => {
                const next = categories.find((item) => item.id === event.target.value)
                change({
                  categoryId: event.target.value,
                  ...(next?.kind === 'team' && draft.feeTierClaim === 'member' ? { feeTierClaim: 'standard' } : {}),
                })
              }}
            >
              {categories.map((item) => (
                <option key={item.id} value={item.id}>
                  {`${item.name} · ${t(`open_events.kind.${item.kind}`)}`}
                </option>
              ))}
            </select>
          ))}

          {kind === 'team' ? (
            <fieldset className="flex flex-col gap-3">
              <legend className="mb-1 font-semibold">{t('open_events.entries.add.team')}</legend>
              {text('teamName', t('open_events.entries.fields.teamName'), { max: ENTRY_LIMITS.teamName })}
              {text('clubName', t('open_events.entries.fields.clubName'), { max: ENTRY_LIMITS.clubName })}
              {field('playersCount', t('open_events.entries.fields.playersCount'), (aria) => (
                <input
                  {...aria}
                  type="number"
                  inputMode="numeric"
                  min={ENTRY_LIMITS.playersMin}
                  max={ENTRY_LIMITS.playersMax}
                  className={FIELD_CLASS}
                  value={draft.playersCount}
                  disabled={pending}
                  onChange={(event) => {
                    change({ playersCount: event.target.value })
                  }}
                />
              ))}
            </fieldset>
          ) : null}

          {kind === 'individual' ? (
            <fieldset className="flex flex-col gap-3">
              <legend className="mb-1 font-semibold">{t('open_events.entries.add.child')}</legend>
              {text('childFirstName', t('open_events.entries.fields.childFirstName'), { max: ENTRY_LIMITS.name })}
              {text('childLastName', t('open_events.entries.fields.childLastName'), { max: ENTRY_LIMITS.name })}
              {field(
                'birthYear',
                t('open_events.entries.fields.birthYear'),
                (aria) => (
                  <input
                    {...aria}
                    type="number"
                    inputMode="numeric"
                    min={category?.birthYearFrom ?? 1900}
                    max={category?.birthYearTo ?? 2100}
                    className={FIELD_CLASS}
                    value={draft.birthYear}
                    disabled={pending}
                    onChange={(event) => {
                      change({ birthYear: event.target.value })
                    }}
                  />
                ),
                category?.birthYearFrom && category.birthYearTo
                  ? t('open_events.entries.add.birthYears', {
                      from: category.birthYearFrom,
                      to: category.birthYearTo,
                    })
                  : undefined,
              )}
              {text('childClubName', t('open_events.entries.fields.childClubName'), { max: ENTRY_LIMITS.clubName })}
            </fieldset>
          ) : null}

          {kind ? (
            <fieldset className="flex flex-col gap-3">
              <legend className="mb-1 font-semibold">
                {t(kind === 'individual' ? 'open_events.entries.add.guardian' : 'open_events.entries.add.contact')}
              </legend>
              {text('contactFirstName', t('open_events.entries.fields.contactFirstName'), {
                max: ENTRY_LIMITS.name,
              })}
              {text('contactLastName', t('open_events.entries.fields.contactLastName'), {
                max: ENTRY_LIMITS.name,
              })}
              {text('email', t('open_events.entries.fields.email'), { max: ENTRY_LIMITS.email, type: 'email' })}
              {text('phone', t('open_events.entries.fields.phone'), { max: 40, type: 'tel' })}
            </fieldset>
          ) : null}

          {kind ? (
            <>
              {field('feeTierClaim', t('open_events.entries.fields.tier'), (aria) => (
                <select
                  {...aria}
                  className={FIELD_CLASS}
                  value={draft.feeTierClaim}
                  disabled={pending}
                  onChange={(event) => {
                    const tier = availableTiers.find((value) => value === event.target.value) ?? 'standard'
                    change({ feeTierClaim: tier, ...(tier === 'partner' ? {} : { partnerClubId: '' }) })
                  }}
                >
                  {availableTiers.map((tier) => (
                    <option key={tier} value={tier}>
                      {t(`open_events.entries.tier.${tier}`)}
                    </option>
                  ))}
                </select>
              ))}
              {draft.feeTierClaim === 'partner'
                ? field('partnerClubId', t('open_events.entries.fields.partnerClub'), (aria) => (
                    <select
                      {...aria}
                      className={FIELD_CLASS}
                      value={draft.partnerClubId}
                      disabled={pending}
                      onChange={(event) => {
                        change({ partnerClubId: event.target.value })
                      }}
                    >
                      <option value="">{t('open_events.entries.add.choosePartner')}</option>
                      {partnerClubs.map((club) => (
                        <option key={club.id} value={club.id}>
                          {club.name}
                        </option>
                      ))}
                    </select>
                  ))
                : null}
              {field(
                'note',
                t('open_events.entries.fields.note'),
                (aria) => (
                  <textarea
                    {...aria}
                    rows={3}
                    className={`${FIELD_CLASS} py-2`}
                    maxLength={ENTRY_LIMITS.note}
                    value={draft.note}
                    disabled={pending}
                    onChange={(event) => {
                      change({ note: event.target.value })
                    }}
                  />
                ),
                t('open_events.entries.add.noteHint'),
              )}
              <div className="flex flex-col gap-1">
                <label htmlFor={`${id}-agreedByPhone`} className="flex min-h-11 cursor-pointer items-start gap-3">
                  <input
                    id={`${id}-agreedByPhone`}
                    name="agreedByPhone"
                    type="checkbox"
                    className="mt-0.5 size-5 shrink-0"
                    checked={draft.agreedByPhone}
                    required
                    aria-invalid={problems.agreedByPhone ? true : undefined}
                    aria-describedby={problems.agreedByPhone ? `${id}-agreedByPhone-problem` : undefined}
                    disabled={pending}
                    onChange={(event) => {
                      change({ agreedByPhone: event.target.checked })
                    }}
                  />
                  <span className="text-sm">{t('open_events.entries.add.agreedByPhone')}</span>
                </label>
                {problems.agreedByPhone ? (
                  <p id={`${id}-agreedByPhone-problem`} className="text-destructive text-sm">
                    {t(problems.agreedByPhone)}
                  </p>
                ) : null}
              </div>
            </>
          ) : null}

          {problems.form ? (
            <Alert style="light" status="error" data-testid="open-entry-add-problem">
              <AlertDescription>{t(problems.form)}</AlertDescription>
            </Alert>
          ) : null}
        </form>
        <SheetFooter>
          <Button
            type="button"
            variant="outline"
            className="min-h-11 w-full sm:w-auto"
            disabled={pending}
            onClick={() => {
              onOpenChange(false)
            }}
          >
            {t('open_events.entries.actions.cancel')}
          </Button>
          <Button
            type="submit"
            form={`${id}-form`}
            className="min-h-11 w-full sm:w-auto"
            disabled={pending || categories.length === 0}
            data-testid="open-entry-add-submit"
          >
            {pending ? t('open_events.entries.actions.saving') : t('open_events.entries.add.submit')}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
