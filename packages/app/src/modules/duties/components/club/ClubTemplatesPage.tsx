'use client'
// `/club/duties/templates` (volunteer duty spec S-D3, REQ-VD09; phase 2, #1127): a coordinator's duty templates of the
// sections they coordinate (every section for the club administrator) — each with its duties and the people it asks
// for — with **Add a template**, **Edit** and **Delete** (with confirmation). The sheet edits the name and 1–12 duties:
// name, number of people, start in minutes from the session's start (negative before it), length in minutes, group or
// whole section, notes; refusals show at their fields, a stale version offers a reload. The page checks
// `duties.coordinate` and the club switch before its first duties read. Phone first (375 px).
import * as React from 'react'
import Link from 'next/link'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@open-mercato/ui/primitives/button'
import { Label } from '@open-mercato/ui/primitives/label'
import { Sheet, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from '@open-mercato/ui/primitives/sheet'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { FEATURE_CHECK_RETRIES, MemberSkeleton, useClubVocabularyT } from '@vereino/ui'
import { SheetContent } from '@/components/ui/dialog'
import {
  CAPACITY_MAX,
  CAPACITY_MIN,
  DURATION_MAX,
  DURATION_MIN,
  DUTIES_COORDINATE_FEATURE,
  DUTIES_FEATURE_QUERY_KEY,
  DUTIES_HREF,
  DUTIES_STATUS_QUERY_KEY,
  DUTIES_TEMPLATES_QUERY_KEY,
  NAME_MAX,
  NOTES_MAX,
  START_OFFSET_MAX,
  START_OFFSET_MIN,
  TEMPLATE_ITEMS_MAX,
  createTemplate,
  deleteTemplate,
  dutiesEnabled,
  fetchTemplates,
  holdsFeature,
  updateTemplate,
  type TemplateItem,
  type TemplateView,
  type TemplatesList,
} from '../duties-client'
import { CARD_CLASS, ConfirmDialog, SlotProblemText, problemOf, type SlotProblem } from '../slot-parts'
import { DutiesClubFrame } from './DutiesClubFrame'

const FIELD_CLASS =
  'border-input bg-background focus-visible:ring-ring min-h-11 w-full rounded-md border px-3 text-base focus-visible:ring-2 focus-visible:outline-none'

type SheetState = { kind: 'create' } | { kind: 'edit'; template: TemplateView } | null

function Templates() {
  const t = useClubVocabularyT(useT(), apiCall)
  const queryClient = useQueryClient()
  const granted = useQuery({
    queryKey: [DUTIES_FEATURE_QUERY_KEY, DUTIES_COORDINATE_FEATURE],
    queryFn: () => holdsFeature(DUTIES_COORDINATE_FEATURE),
    retry: FEATURE_CHECK_RETRIES,
  })
  const enabled = useQuery({
    queryKey: [DUTIES_STATUS_QUERY_KEY],
    queryFn: dutiesEnabled,
    enabled: granted.data === true,
    retry: false,
  })
  const list = useQuery({
    queryKey: [DUTIES_TEMPLATES_QUERY_KEY, 'mine'],
    queryFn: () => fetchTemplates(),
    enabled: granted.data === true && enabled.data === true,
    retry: false,
  })
  const [sheet, setSheet] = React.useState<SheetState>(null)
  const [pending, setPending] = React.useState<TemplateView | null>(null)
  const [busy, setBusy] = React.useState(false)
  const [announcement, setAnnouncement] = React.useState('')
  const [problems, setProblems] = React.useState<Record<string, SlotProblem | null>>({})

  if (granted.isLoading || (granted.data === true && (enabled.isLoading || list.isLoading))) {
    return <MemberSkeleton shape="rows" label={t('duties.templates.loading')} />
  }
  if (granted.data !== true || enabled.data !== true) {
    return (
      <p className="text-muted-foreground max-w-prose text-sm" data-testid="duties-page-off">
        {granted.data === true ? t('duties.my.off') : t('duties.templates.noAccess')}
      </p>
    )
  }
  if (list.isError || !list.data) {
    return (
      <section className={CARD_CLASS} data-testid="duties-templates-error">
        <p className="text-sm">{t('duties.templates.error')}</p>
        <Button type="button" variant="outline" className="min-h-11 self-start" onClick={() => void list.refetch()}>
          {t('duties.club.retry')}
        </Button>
      </section>
    )
  }
  const data = list.data
  const refresh = () => queryClient.invalidateQueries({ queryKey: [DUTIES_TEMPLATES_QUERY_KEY] })

  const remove = async (template: TemplateView) => {
    setBusy(true)
    setProblems((current) => ({ ...current, [template.id]: null }))
    try {
      const outcome = await deleteTemplate(template.id, template.updatedAt)
      if (outcome.ok) setAnnouncement(t('duties.templates.deleted', { name: template.name }))
      else setProblems((current) => ({ ...current, [template.id]: problemOf(outcome, t) }))
    } finally {
      setBusy(false)
      setPending(null)
      await refresh()
    }
  }

  return (
    <div className="flex flex-col gap-4" data-testid="duties-templates">
      <Link href={DUTIES_HREF} className="text-primary inline-flex min-h-11 items-center text-sm underline">
        {t('duties.templates.back')}
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">{t('duties.templates.title')}</h1>
        {data.sections.length > 0 ? (
          <Button
            type="button"
            className="min-h-11"
            data-testid="duties-template-add"
            disabled={busy}
            onClick={() => {
              setSheet({ kind: 'create' })
            }}
          >
            {t('duties.templates.add')}
          </Button>
        ) : null}
      </div>
      <p className="text-muted-foreground max-w-prose text-sm">{t('duties.templates.intro')}</p>
      <p className="sr-only" aria-live="polite" data-testid="duties-templates-live">
        {announcement}
      </p>
      {data.items.length === 0 ? (
        <p className="text-muted-foreground text-sm" data-testid="duties-templates-empty">
          {data.sections.length > 0 ? t('duties.templates.empty') : t('duties.templates.noSections')}
        </p>
      ) : (
        <ul className="flex flex-col gap-2" aria-label={t('duties.templates.title')}>
          {data.items.map((template) => {
            const titleId = `duties-template-${template.id}`
            return (
              <li
                key={template.id}
                className={CARD_CLASS}
                data-testid="duties-template"
                data-template-id={template.id}
                aria-labelledby={titleId}
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span id={titleId} className="font-medium">
                    {template.name}
                  </span>
                  <span className="text-muted-foreground text-sm">{template.sectionName}</span>
                </div>
                <p className="text-muted-foreground text-sm">
                  {t('duties.templates.summary', { duties: template.items.length, people: template.people })}
                </p>
                <ul className="flex flex-col gap-1 text-sm">
                  {template.items.map((item, index) => (
                    <li key={`${item.name}-${String(index)}`}>
                      {t('duties.templates.apply.times', { count: item.capacity, name: item.name })} ·{' '}
                      {t('duties.templates.itemWhen', {
                        offset: offsetLabel(item.startOffsetMinutes, t),
                        minutes: item.durationMinutes,
                      })}
                    </li>
                  ))}
                </ul>
                {template.canEdit ? (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11"
                      data-testid="duties-template-edit"
                      aria-describedby={titleId}
                      disabled={busy}
                      onClick={() => {
                        setSheet({ kind: 'edit', template })
                      }}
                    >
                      {t('duties.staff.edit')}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11"
                      data-testid="duties-template-delete"
                      aria-describedby={titleId}
                      disabled={busy}
                      onClick={() => {
                        setPending(template)
                      }}
                    >
                      {t('duties.templates.delete')}
                    </Button>
                  </div>
                ) : null}
                <SlotProblemText problem={problems[template.id] ?? null} onReload={() => void refresh()} />
              </li>
            )
          })}
        </ul>
      )}
      <ConfirmDialog
        open={pending !== null}
        title={t('duties.templates.deleteConfirm.title')}
        text={pending ? t('duties.templates.deleteConfirm.text', { name: pending.name }) : ''}
        confirmLabel={t('duties.templates.delete')}
        confirmTestId="duties-template-delete-confirm"
        destructive
        busy={busy}
        onClose={() => {
          setPending(null)
        }}
        onConfirm={() => {
          if (pending) void remove(pending)
        }}
      />
      {sheet ? (
        <TemplateSheet
          state={sheet}
          data={data}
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
    </div>
  )
}

/** "1 h 30 min before the start", "at the start", "45 min after the start". */
function offsetLabel(minutes: number, t: (key: string, params?: Record<string, string | number>) => string): string {
  if (minutes === 0) return t('duties.templates.offset.atStart')
  const abs = Math.abs(minutes)
  const span =
    abs >= 60 && abs % 60 !== 0
      ? t('duties.templates.offset.hoursMinutes', { hours: Math.floor(abs / 60), minutes: abs % 60 })
      : abs >= 60
        ? t('duties.templates.offset.hours', { hours: abs / 60 })
        : t('duties.templates.offset.minutes', { minutes: abs })
  return t(minutes < 0 ? 'duties.templates.offset.before' : 'duties.templates.offset.after', { span })
}

type ItemDraft = {
  name: string
  capacity: string
  startOffsetMinutes: string
  durationMinutes: string
  audience: TemplateItem['audience']
  notes: string
}

type ItemErrors = Partial<Record<keyof ItemDraft, string>>

function draftOf(item: TemplateItem): ItemDraft {
  return {
    name: item.name,
    capacity: String(item.capacity),
    startOffsetMinutes: String(item.startOffsetMinutes),
    durationMinutes: String(item.durationMinutes),
    audience: item.audience,
    notes: item.notes ?? '',
  }
}

const EMPTY_ITEM: ItemDraft = {
  name: '',
  capacity: '1',
  startOffsetMinutes: '0',
  durationMinutes: '60',
  audience: 'group',
  notes: '',
}

const ITEM_FIELDS: readonly (keyof ItemDraft)[] = [
  'name',
  'capacity',
  'startOffsetMinutes',
  'durationMinutes',
  'audience',
  'notes',
]

function TemplateSheet({
  state,
  data,
  onClose,
  onSaved,
  onConflict,
}: {
  state: NonNullable<SheetState>
  data: TemplatesList
  onClose: () => void
  onSaved: (message: string) => Promise<void>
  onConflict: () => void
}) {
  const t = useClubVocabularyT(useT(), apiCall)
  const id = React.useId()
  const template = state.kind === 'edit' ? state.template : null
  const [sectionId, setSectionId] = React.useState(template?.sectionId ?? data.sections.at(0)?.id ?? '')
  const [name, setName] = React.useState(template?.name ?? '')
  const [items, setItems] = React.useState<ItemDraft[]>(template ? template.items.map(draftOf) : [{ ...EMPTY_ITEM }])
  const [nameError, setNameError] = React.useState<string | null>(null)
  const [itemErrors, setItemErrors] = React.useState<ItemErrors[]>([])
  const [problem, setProblem] = React.useState<SlotProblem | null>(null)
  const [busy, setBusy] = React.useState(false)

  const setItem = (index: number, patch: Partial<ItemDraft>) => {
    setItems((current) => current.map((item, at) => (at === index ? { ...item, ...patch } : item)))
  }

  const between = (value: string, min: number, max: number) => {
    const number = Number(value)
    return value.trim() !== '' && Number.isInteger(number) && number >= min && number <= max
  }

  const validate = (): { name: string | null; items: ItemErrors[] } => ({
    name:
      name.trim().length < 1 || name.trim().length > NAME_MAX
        ? t('duties.staff.form.errors.name', { max: NAME_MAX })
        : null,
    items: items.map((item) => {
      const errors: ItemErrors = {}
      if (item.name.trim().length < 1 || item.name.trim().length > NAME_MAX) {
        errors.name = t('duties.staff.form.errors.name', { max: NAME_MAX })
      }
      if (!between(item.capacity, CAPACITY_MIN, CAPACITY_MAX)) {
        errors.capacity = t('duties.staff.form.errors.capacity', { min: CAPACITY_MIN, max: CAPACITY_MAX })
      }
      if (!between(item.startOffsetMinutes, START_OFFSET_MIN, START_OFFSET_MAX)) {
        errors.startOffsetMinutes = t('duties.templates.form.errors.offset', {
          min: START_OFFSET_MIN,
          max: START_OFFSET_MAX,
        })
      }
      if (!between(item.durationMinutes, DURATION_MIN, DURATION_MAX)) {
        errors.durationMinutes = t('duties.templates.form.errors.duration', { min: DURATION_MIN, max: DURATION_MAX })
      }
      if (item.notes.length > NOTES_MAX) errors.notes = t('duties.staff.form.errors.notes', { max: NOTES_MAX })
      return errors
    }),
  })

  const submit = async () => {
    setProblem(null)
    const local = validate()
    setNameError(local.name)
    setItemErrors(local.items)
    if (local.name || local.items.some((errors) => Object.keys(errors).length > 0)) return
    const input = {
      name: name.trim(),
      items: items.map((item) => ({
        name: item.name.trim(),
        capacity: Number(item.capacity),
        startOffsetMinutes: Number(item.startOffsetMinutes),
        durationMinutes: Number(item.durationMinutes),
        audience: item.audience,
        notes: item.notes.trim() ? item.notes.trim() : null,
      })),
    }
    setBusy(true)
    try {
      const outcome = template
        ? await updateTemplate(template.id, input, template.updatedAt)
        : await createTemplate(sectionId, input)
      if (outcome.ok) {
        await onSaved(t(template ? 'duties.templates.saved' : 'duties.templates.added', { name: input.name }))
        return
      }
      const message = outcome.message ?? t('duties.club.writeError')
      if (outcome.code === 'duties_template_name_taken') setNameError(message)
      else if (outcome.code === 'optimistic_lock_conflict')
        setProblem({ text: t('duties.club.conflict'), reload: true })
      else if (outcome.status === 400 && outcome.issues.length > 0) {
        const next: ItemErrors[] = items.map(() => ({}))
        for (const issue of outcome.issues) {
          const [head, index, field] = issue.path ?? []
          if (head === 'name') setNameError(issue.message ?? message)
          if (head === 'items' && typeof index === 'number' && typeof field === 'string') {
            const key = ITEM_FIELDS.find((entry) => entry === field)
            const target = next.at(index)
            if (key && target) target[key] = issue.message ?? message
          }
        }
        setItemErrors(next)
      } else setProblem({ text: message, reload: false })
    } finally {
      setBusy(false)
    }
  }

  const fieldId = (index: number, key: keyof ItemDraft) => `${id}-item-${String(index)}-${key}`
  const errorOf = (index: number, key: keyof ItemDraft) => itemErrors[index]?.[key]
  const describedBy = (index: number, key: keyof ItemDraft, hint?: string) =>
    [hint, errorOf(index, key) ? `${fieldId(index, key)}-error` : null].filter(Boolean).join(' ') || undefined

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
        data-testid="duties-template-form"
      >
        <SheetHeader>
          <SheetTitle>
            {t(template ? 'duties.templates.form.editTitle' : 'duties.templates.form.createTitle')}
          </SheetTitle>
          <SheetDescription>{t('duties.templates.form.description')}</SheetDescription>
        </SheetHeader>
        <form
          className="flex min-h-0 flex-col gap-3 overflow-y-auto px-4 pb-2"
          noValidate
          onSubmit={(event) => {
            event.preventDefault()
            void submit()
          }}
        >
          {!template && data.sections.length > 1 ? (
            <div className="flex flex-col gap-1">
              <Label htmlFor={`${id}-section`}>{t('duties.templates.form.section')}</Label>
              <select
                id={`${id}-section`}
                className={FIELD_CLASS}
                value={sectionId}
                data-testid="duties-template-section"
                onChange={(event) => {
                  setSectionId(event.target.value)
                }}
              >
                {data.sections.map((section) => (
                  <option key={section.id} value={section.id}>
                    {section.name}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${id}-name`}>{t('duties.templates.form.name')}</Label>
            <input
              id={`${id}-name`}
              className={FIELD_CLASS}
              value={name}
              maxLength={NAME_MAX}
              required
              aria-invalid={nameError ? true : undefined}
              aria-describedby={nameError ? `${id}-name-error` : undefined}
              data-testid="duties-template-name"
              onChange={(event) => {
                setName(event.target.value)
              }}
            />
            <FieldError id={`${id}-name-error`} message={nameError ?? undefined} />
          </div>
          {items.map((item, index) => (
            <fieldset
              key={index}
              className="flex flex-col gap-2 rounded-md border p-3"
              data-testid="duties-template-item"
            >
              <legend className="px-1 text-sm font-medium">
                {t('duties.templates.form.item', { number: index + 1 })}
              </legend>
              <div className="flex flex-col gap-1">
                <Label htmlFor={fieldId(index, 'name')}>{t('duties.staff.form.name')}</Label>
                <input
                  id={fieldId(index, 'name')}
                  className={FIELD_CLASS}
                  value={item.name}
                  maxLength={NAME_MAX}
                  aria-invalid={errorOf(index, 'name') ? true : undefined}
                  aria-describedby={describedBy(index, 'name')}
                  data-testid="duties-template-item-name"
                  onChange={(event) => {
                    setItem(index, { name: event.target.value })
                  }}
                />
                <FieldError id={`${fieldId(index, 'name')}-error`} message={errorOf(index, 'name')} />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <NumberField
                  id={fieldId(index, 'capacity')}
                  label={t('duties.staff.form.capacity')}
                  value={item.capacity}
                  min={CAPACITY_MIN}
                  max={CAPACITY_MAX}
                  error={errorOf(index, 'capacity')}
                  describedBy={describedBy(index, 'capacity')}
                  testId="duties-template-item-capacity"
                  onChange={(value) => {
                    setItem(index, { capacity: value })
                  }}
                />
                <NumberField
                  id={fieldId(index, 'startOffsetMinutes')}
                  label={t('duties.templates.form.offset')}
                  hint={t('duties.templates.form.offsetHint')}
                  value={item.startOffsetMinutes}
                  min={START_OFFSET_MIN}
                  max={START_OFFSET_MAX}
                  error={errorOf(index, 'startOffsetMinutes')}
                  describedBy={describedBy(index, 'startOffsetMinutes', `${fieldId(index, 'startOffsetMinutes')}-hint`)}
                  testId="duties-template-item-offset"
                  onChange={(value) => {
                    setItem(index, { startOffsetMinutes: value })
                  }}
                />
                <NumberField
                  id={fieldId(index, 'durationMinutes')}
                  label={t('duties.templates.form.duration')}
                  value={item.durationMinutes}
                  min={DURATION_MIN}
                  max={DURATION_MAX}
                  error={errorOf(index, 'durationMinutes')}
                  describedBy={describedBy(index, 'durationMinutes')}
                  testId="duties-template-item-duration"
                  onChange={(value) => {
                    setItem(index, { durationMinutes: value })
                  }}
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor={fieldId(index, 'audience')}>{t('duties.staff.form.audience')}</Label>
                <select
                  id={fieldId(index, 'audience')}
                  className={FIELD_CLASS}
                  value={item.audience}
                  data-testid="duties-template-item-audience"
                  onChange={(event) => {
                    setItem(index, { audience: event.target.value === 'section' ? 'section' : 'group' })
                  }}
                >
                  <option value="group">{t('duties.staff.audience.group')}</option>
                  <option value="section">{t('duties.staff.audience.section')}</option>
                </select>
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor={fieldId(index, 'notes')}>{t('duties.staff.form.notes')}</Label>
                <textarea
                  id={fieldId(index, 'notes')}
                  className={`${FIELD_CLASS} py-2`}
                  rows={2}
                  value={item.notes}
                  maxLength={NOTES_MAX}
                  aria-invalid={errorOf(index, 'notes') ? true : undefined}
                  aria-describedby={describedBy(index, 'notes')}
                  onChange={(event) => {
                    setItem(index, { notes: event.target.value })
                  }}
                />
                <FieldError id={`${fieldId(index, 'notes')}-error`} message={errorOf(index, 'notes')} />
              </div>
              {items.length > 1 ? (
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 self-start"
                  data-testid="duties-template-item-remove"
                  onClick={() => {
                    setItems((current) => current.filter((_, at) => at !== index))
                    setItemErrors((current) => current.filter((_, at) => at !== index))
                  }}
                >
                  {t('duties.templates.form.removeItem', { number: index + 1 })}
                </Button>
              ) : null}
            </fieldset>
          ))}
          {items.length < TEMPLATE_ITEMS_MAX ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11 self-start"
              data-testid="duties-template-item-add"
              onClick={() => {
                setItems((current) => [...current, { ...EMPTY_ITEM }])
              }}
            >
              {t('duties.templates.form.addItem')}
            </Button>
          ) : null}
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
            data-testid="duties-template-save"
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

function NumberField({
  id,
  label,
  hint,
  value,
  min,
  max,
  error,
  describedBy,
  testId,
  onChange,
}: {
  id: string
  label: string
  hint?: string
  value: string
  min: number
  max: number
  error: string | undefined
  describedBy: string | undefined
  testId: string
  onChange: (value: string) => void
}) {
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id}>{label}</Label>
      <input
        id={id}
        type="number"
        // A phone's numeric keypad has no minus sign: a field that takes negative numbers keeps the full keyboard.
        inputMode={min < 0 ? undefined : 'numeric'}
        min={min}
        max={max}
        className={FIELD_CLASS}
        value={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        data-testid={testId}
        onChange={(event) => {
          onChange(event.target.value)
        }}
      />
      {hint ? (
        <p id={`${id}-hint`} className="text-muted-foreground text-xs">
          {hint}
        </p>
      ) : null}
      <FieldError id={`${id}-error`} message={error} />
    </div>
  )
}

function FieldError({ id, message }: { id: string; message: string | undefined }) {
  if (!message) return null
  return (
    <p id={id} className="text-destructive text-sm" role="alert">
      {message}
    </p>
  )
}

export function ClubTemplatesPage() {
  return <DutiesClubFrame>{() => <Templates />}</DutiesClubFrame>
}
