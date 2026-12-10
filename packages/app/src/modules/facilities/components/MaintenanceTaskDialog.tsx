'use client'
// The "Plan maintenance" / "Edit maintenance" dialog (facilities spec B-27 maintenance tab, M-11 "Plan maintenance";
// REQ-022, DD-36; #128). The full form (the panel) takes the place, the kind of work, who is responsible, the schedule
// — one-off by a time window or a due date, recurring by date ("every N days / weeks / months / years" from a due
// date) or by hours of use — the cost and notes. The window form (`/club/places/[placeId]`) plans a one-off window on
// the place of the timeline. A coded refusal is shown at its field (409 `maintenance_scheduled`, 422 window, schedule
// and threshold problems); an edit sends the task's version as the lock token and a 409 conflict surfaces through the
// platform's conflict UI. A window over existing entries marks them to be moved (`flagged`), shown in the toast.
// Required fields (#1331): each carries `*` and `aria-required`; a save with a missing or wrong field lists the problems
// at the top, marks each field and moves the focus to the first one, and the marks follow the typing. A coded refusal
// that names a field shown here takes the same place and the focus once the request is over.
import * as React from 'react'
import type { CrudFieldOption } from '@open-mercato/ui/backend/CrudForm'
import { surfaceRecordConflict } from '@open-mercato/ui/backend/conflicts'
import { Button } from '@open-mercato/ui/primitives/button'
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@open-mercato/ui/primitives/dialog'
import { Input } from '@open-mercato/ui/primitives/input'
import { Label } from '@open-mercato/ui/primitives/label'
import { Radio, RadioGroup } from '@open-mercato/ui/primitives/radio'
import { SegmentedControl, SegmentedControlItem } from '@open-mercato/ui/primitives/segmented-control'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@open-mercato/ui/primitives/select'
import { Textarea } from '@open-mercato/ui/primitives/textarea'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { errorCodeOf } from '@vereino/core'
import {
  ErrorSummary,
  FieldErrorMessage,
  RequiredMark,
  RequiredNote,
  fieldProblemProps,
  focusField,
  focusFirstProblem,
  problemOf,
  withServerProblem,
  type FieldProblem,
} from '@vereino/ui'
import {
  MAINTENANCE_KINDS,
  MAINTENANCE_RESPONSIBLE,
  MAINTENANCE_SCHEDULE_TYPES,
  MAX_RECURRENCE_INTERVAL,
  MAX_USAGE_HOURS_THRESHOLD,
  parseMaintenanceRecurrence,
  type MaintenanceKind,
  type MaintenanceRecurrence,
  type MaintenanceResponsible,
  type MaintenanceScheduleType,
} from '../lib/maintenance'
import { amountToMinor, codedMessage, errorMessage, minorToAmount } from './facilities-client'
import {
  RECURRENCE_FREQUENCIES,
  createMaintenanceTask,
  fieldOfError,
  recurrenceRuleOf,
  updateMaintenanceTask,
  type MaintenanceTaskRow,
  type MaintenanceWriteResult,
} from './maintenance-client'
import { DialogContent } from '@/components/ui/dialog'

const NOTES_MAX_LENGTH = 2000

type Field =
  'placeId' | 'kind' | 'startsAt' | 'endsAt' | 'dueDate' | 'recurrenceRule' | 'usageHoursThreshold' | 'cost' | 'notes'

const FIELDS: readonly Field[] = [
  'placeId',
  'kind',
  'startsAt',
  'endsAt',
  'dueDate',
  'recurrenceRule',
  'usageHoursThreshold',
  'cost',
  'notes',
]

type When = 'window' | 'due'

const isOne = <T extends string>(list: readonly T[], value: string, fallback: T): T =>
  list.find((entry) => entry === value) ?? fallback

export type MaintenanceTaskDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** The places a task may be planned on (a create); one entry fixes the place. */
  places: CrudFieldOption[]
  /** The task to change; a create without it. */
  task?: MaintenanceTaskRow | null
  /** The window form of the place timeline: a one-off window only. */
  windowOnly?: boolean
  /** The `datetime-local` values the window starts with. */
  initialWindow?: { startsAt: string; endsAt: string }
  /** A `datetime-local` value as an ISO instant (null when invalid), and back. */
  toInstant: (local: string) => string | null
  toLocal: (iso: string | null | undefined) => string
  /** A note under the window inputs, e.g. the time zone they are read in. */
  windowHelp?: string
  onSaved: (result: MaintenanceWriteResult | null) => void | Promise<void>
  /** Refreshes the reads after a conflict. */
  onRefresh?: () => void
  testId?: string
}

export function MaintenanceTaskDialog({
  open,
  onOpenChange,
  places,
  task,
  windowOnly = false,
  initialWindow,
  toInstant,
  toLocal,
  windowHelp,
  onSaved,
  onRefresh,
  testId = 'facilities-maintenance-dialog',
}: MaintenanceTaskDialogProps) {
  const t = useT()
  const ids = React.useId()
  const editing = Boolean(task)
  const recurrence = task?.recurrenceRule ? parseMaintenanceRecurrence(task.recurrenceRule) : null
  const [placeId, setPlaceId] = React.useState(task?.placeId ?? (places.length === 1 ? (places[0]?.value ?? '') : ''))
  const [kind, setKind] = React.useState<MaintenanceKind | ''>(task ? isOne(MAINTENANCE_KINDS, task.kind, 'other') : '')
  const [responsible, setResponsible] = React.useState<MaintenanceResponsible>(
    task ? isOne(MAINTENANCE_RESPONSIBLE, task.responsible, 'club') : 'club',
  )
  const [scheduleType, setScheduleType] = React.useState<MaintenanceScheduleType>(
    task ? isOne(MAINTENANCE_SCHEDULE_TYPES, task.scheduleType, 'one_off') : 'one_off',
  )
  const [when, setWhen] = React.useState<When>(task && !task.startsAt && task.dueDate ? 'due' : 'window')
  const [startsAt, setStartsAt] = React.useState(task ? toLocal(task.startsAt) : (initialWindow?.startsAt ?? ''))
  const [endsAt, setEndsAt] = React.useState(task ? toLocal(task.endsAt) : (initialWindow?.endsAt ?? ''))
  const [dueDate, setDueDate] = React.useState(task?.dueDate ?? '')
  const [freq, setFreq] = React.useState<MaintenanceRecurrence['freq']>(recurrence?.freq ?? 'YEARLY')
  const [intervalText, setIntervalText] = React.useState(String(recurrence?.interval ?? 1))
  const [threshold, setThreshold] = React.useState(
    task?.usageHoursThreshold !== null && task?.usageHoursThreshold !== undefined
      ? String(task.usageHoursThreshold)
      : '',
  )
  const [cost, setCost] = React.useState(
    task?.cost !== null && task?.cost !== undefined ? minorToAmount(task.cost) : '',
  )
  const [notes, setNotes] = React.useState(task?.notes ?? '')
  const [pending, setPending] = React.useState(false)
  const [problem, setProblem] = React.useState<string | null>(null)
  // A failed save turns the field marks on; from then on they follow the typing (#1331).
  const [attempted, setAttempted] = React.useState(false)
  const [serverProblem, setServerProblem] = React.useState<{ field: Field; message: string } | null>(null)

  const usesWindow = windowOnly || (scheduleType === 'one_off' && when === 'window')
  const usesDue = !windowOnly && (scheduleType === 'date_recurring' || (scheduleType === 'one_off' && when === 'due'))

  const fieldIds: Record<Field, string> = {
    placeId: `${ids}-place`,
    kind: `${ids}-kind`,
    startsAt: `${ids}-start`,
    endsAt: `${ids}-end`,
    dueDate: `${ids}-due`,
    recurrenceRule: `${ids}-interval`,
    usageHoursThreshold: `${ids}-threshold`,
    cost: `${ids}-cost`,
    notes: `${ids}-notes`,
  }
  /** The fields the dialog shows now; a refusal naming another one stays in the line under the form. */
  const shown: Record<Field, boolean> = {
    placeId: places.length > 1 || editing,
    kind: true,
    startsAt: usesWindow,
    endsAt: usesWindow,
    dueDate: usesDue,
    recurrenceRule: !windowOnly && scheduleType === 'date_recurring',
    usageHoursThreshold: !windowOnly && scheduleType === 'usage_hours',
    cost: !windowOnly,
    notes: true,
  }

  /** The field problems of the current input and the values the request is built from. */
  const check = () => {
    const next: Partial<Record<Field, string>> = {}
    if (!placeId) next.placeId = t('facilities.maintenance.required.place')
    if (!kind) next.kind = t('facilities.maintenance.required.kind')
    let start: string | null = null
    let end: string | null = null
    if (usesWindow) {
      start = toInstant(startsAt)
      end = toInstant(endsAt)
      if (!start) next.startsAt = t('facilities.maintenance.required.startsAt')
      if (!end) next.endsAt = t('facilities.maintenance.required.endsAt')
      else if (start && new Date(end).getTime() <= new Date(start).getTime()) {
        next.endsAt = t('facilities.errors.maintenance_window_invalid')
      }
    }
    if (usesDue && !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) next.dueDate = t('facilities.maintenance.required.dueDate')
    const every = Number(intervalText)
    if (scheduleType === 'date_recurring' && !windowOnly) {
      if (!Number.isInteger(every) || every < 1 || every > MAX_RECURRENCE_INTERVAL) {
        next.recurrenceRule = t('facilities.maintenance.errors.interval', { max: MAX_RECURRENCE_INTERVAL })
      }
    }
    const hours = Number(threshold)
    if (scheduleType === 'usage_hours' && !windowOnly) {
      if (!threshold.trim() || !Number.isInteger(hours) || hours < 1 || hours > MAX_USAGE_HOURS_THRESHOLD) {
        next.usageHoursThreshold = t('facilities.errors.maintenance_usage_threshold_invalid')
      }
    }
    const minor = cost.trim() ? amountToMinor(cost) : null
    if (cost.trim() && minor === null) next.cost = t('facilities.maintenance.errors.cost')
    const found: FieldProblem[] = FIELDS.flatMap((field) => {
      const message = next[field]
      return message ? [{ fieldId: fieldIds[field], message }] : []
    })
    return { found, start, end, every, hours, minor }
  }

  const problems: FieldProblem[] = withServerProblem(
    attempted ? check().found : [],
    serverProblem ? { fieldId: fieldIds[serverProblem.field], message: serverProblem.message } : null,
    FIELDS.map((field) => fieldIds[field]),
  )

  /** A change of the input: the refusal of the last save no longer stands. */
  const edited = () => {
    setServerProblem(null)
    setProblem(null)
  }

  /** The request body, or null with the field problems shown and the first one focused. */
  const build = (): Record<string, unknown> | null => {
    const { found, start, end, every, hours, minor } = check()
    setServerProblem(null)
    setProblem(null)
    if (found.length > 0) {
      setAttempted(true)
      focusFirstProblem(found)
      return null
    }
    const type: MaintenanceScheduleType = windowOnly ? 'one_off' : scheduleType
    return {
      ...(editing ? {} : { placeId, scheduleType: type }),
      kind,
      responsible,
      startsAt: usesWindow ? start : null,
      endsAt: usesWindow ? end : null,
      dueDate: usesDue ? dueDate : null,
      recurrenceRule: type === 'date_recurring' ? recurrenceRuleOf(freq, every) : null,
      usageHoursThreshold: type === 'usage_hours' ? hours : null,
      ...(windowOnly ? {} : { cost: minor }),
      notes: notes.trim() ? notes.trim() : null,
    }
  }

  const submit = async () => {
    if (pending) return
    const body = build()
    if (!body) return
    setPending(true)
    try {
      const call = task
        ? await updateMaintenanceTask(task, body)
        : await createMaintenanceTask(body as Parameters<typeof createMaintenanceTask>[0])
      onOpenChange(false)
      await onSaved(call.result ?? null)
    } catch (error: unknown) {
      if (task && surfaceRecordConflict(error, t, { onRefresh })) {
        onOpenChange(false)
        return
      }
      const code = errorCodeOf(error)
      const message = codedMessage(error, t)
      const field = fieldOfError(error, code)
      const known = FIELDS.find((entry) => entry === field)
      if (message && known && shown[known]) {
        setServerProblem({ field: known, message })
        pendingFocus.current = fieldIds[known]
      } else {
        setProblem(message ?? errorMessage(error, t('facilities.maintenance.errors.save')))
      }
    } finally {
      setPending(false)
    }
  }

  // The field a refusal named takes the focus once the request is over: while it runs, the inputs are disabled.
  const pendingFocus = React.useRef<string | null>(null)
  React.useEffect(() => {
    if (pending || !pendingFocus.current) return
    focusField(pendingFocus.current)
    pendingFocus.current = null
  }, [pending, serverProblem])

  /** The message under a field. */
  const fieldProblem = (field: Field) => (
    <FieldErrorMessage
      fieldId={fieldIds[field]}
      message={problemOf(problems, fieldIds[field])}
      data-testid={`${testId}-${field}-error`}
    />
  )
  /** The ARIA of a field: invalid and described by its message when it has a problem, else by its hint. */
  const fieldProps = (field: Field, hint?: string) => fieldProblemProps(problems, fieldIds[field], hint)

  const title = task
    ? t('facilities.maintenance.edit.title')
    : windowOnly
      ? t('facilities.maintenance.plan.windowTitle')
      : t('facilities.maintenance.plan.title')

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        size="lg"
        closeAriaLabel={t('facilities.common.close')}
        data-testid={testId}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
            event.preventDefault()
            void submit()
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {windowOnly ? t('facilities.maintenance.plan.windowHelp') : t('facilities.maintenance.plan.help')}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-5">
          <ErrorSummary
            title={t('foundation.forms.problemsTitle')}
            problems={problems}
            data-testid={`${testId}-problems`}
          />
          <RequiredNote text={t('foundation.forms.requiredNote')} />
          {places.length > 1 || editing ? (
            <div className="flex flex-col gap-1">
              <Label htmlFor={`${ids}-place`}>
                {t('facilities.fields.place')}
                <RequiredMark />
              </Label>
              <Select
                value={placeId}
                disabled={pending || editing}
                onValueChange={(next: string) => {
                  setPlaceId(next)
                  edited()
                }}
              >
                <SelectTrigger
                  id={`${ids}-place`}
                  data-testid={`${testId}-place`}
                  aria-required
                  {...fieldProps('placeId')}
                >
                  <SelectValue placeholder={t('facilities.fields.place.choose')} />
                </SelectTrigger>
                <SelectContent>
                  {editing && task && !places.some((option) => option.value === task.placeId) ? (
                    <SelectItem value={task.placeId}>
                      {task.placeName ?? t('facilities.common.unknownPlace')}
                    </SelectItem>
                  ) : null}
                  {places.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {fieldProblem('placeId')}
            </div>
          ) : places.length === 1 ? (
            <p className="text-sm">
              <span className="font-medium">{t('facilities.fields.place')}:</span> {places[0]?.label}
            </p>
          ) : (
            <p className="text-destructive text-sm" role="alert">
              {t('facilities.maintenance.errors.noPlaces')}
            </p>
          )}

          <div className="flex flex-col gap-1">
            <Label htmlFor={`${ids}-kind`}>
              {t('facilities.maintenance.fields.kind')}
              <RequiredMark />
            </Label>
            <Select
              value={kind}
              disabled={pending}
              onValueChange={(next: string) => {
                setKind(isOne(MAINTENANCE_KINDS, next, 'other'))
                edited()
              }}
            >
              <SelectTrigger id={`${ids}-kind`} data-testid={`${testId}-kind`} aria-required {...fieldProps('kind')}>
                <SelectValue placeholder={t('facilities.maintenance.fields.kind.choose')} />
              </SelectTrigger>
              <SelectContent>
                {MAINTENANCE_KINDS.map((entry) => (
                  <SelectItem key={entry} value={entry}>
                    {t(`facilities.maintenance.kinds.${entry}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {fieldProblem('kind')}
          </div>

          {windowOnly ? null : (
            <div className="flex flex-col gap-2">
              <span id={`${ids}-responsible`} className="text-sm font-medium">
                {t('facilities.maintenance.fields.responsible')}
              </span>
              <SegmentedControl
                value={responsible}
                onValueChange={(next: string) => {
                  setResponsible(isOne(MAINTENANCE_RESPONSIBLE, next, 'club'))
                  edited()
                }}
                aria-labelledby={`${ids}-responsible`}
                data-testid={`${testId}-responsible`}
              >
                {MAINTENANCE_RESPONSIBLE.map((entry) => (
                  <SegmentedControlItem key={entry} value={entry}>
                    {t(`facilities.maintenance.responsible.${entry}`)}
                  </SegmentedControlItem>
                ))}
              </SegmentedControl>
            </div>
          )}

          {windowOnly || editing ? null : (
            <div className="flex flex-col gap-2">
              <span id={`${ids}-schedule`} className="text-sm font-medium">
                {t('facilities.maintenance.fields.scheduleType')}
              </span>
              <SegmentedControl
                value={scheduleType}
                onValueChange={(next: string) => {
                  setScheduleType(isOne(MAINTENANCE_SCHEDULE_TYPES, next, 'one_off'))
                  setAttempted(false)
                  edited()
                }}
                aria-labelledby={`${ids}-schedule`}
                data-testid={`${testId}-schedule-type`}
              >
                {MAINTENANCE_SCHEDULE_TYPES.map((entry) => (
                  <SegmentedControlItem key={entry} value={entry}>
                    {t(`facilities.maintenance.scheduleType.${entry}`)}
                  </SegmentedControlItem>
                ))}
              </SegmentedControl>
              <p className="text-muted-foreground text-xs">
                {t(`facilities.maintenance.scheduleType.${scheduleType}.help`)}
              </p>
            </div>
          )}

          {!windowOnly && scheduleType === 'one_off' ? (
            <fieldset className="flex flex-col gap-2">
              <legend id={`${ids}-when`} className="mb-1 text-sm font-medium">
                {t('facilities.maintenance.fields.when')}
              </legend>
              <RadioGroup
                aria-labelledby={`${ids}-when`}
                className="flex flex-col gap-2 sm:flex-row"
                value={when}
                onValueChange={(value: string) => {
                  setWhen(value === 'due' ? 'due' : 'window')
                  edited()
                }}
              >
                {(['window', 'due'] as const).map((entry) => (
                  <label
                    key={entry}
                    htmlFor={`${ids}-when-${entry}`}
                    className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md border px-3 py-2"
                    data-testid={`${testId}-when-${entry}`}
                  >
                    <Radio id={`${ids}-when-${entry}`} value={entry} disabled={pending} />
                    <span className="text-sm font-medium">{t(`facilities.maintenance.when.${entry}`)}</span>
                  </label>
                ))}
              </RadioGroup>
            </fieldset>
          ) : null}

          {usesWindow ? (
            <div className="flex flex-col gap-1">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="flex flex-col gap-1">
                  <Label htmlFor={`${ids}-start`}>
                    {t('facilities.maintenance.fields.startsAt')}
                    <RequiredMark />
                  </Label>
                  <Input
                    id={`${ids}-start`}
                    type="datetime-local"
                    className="min-h-11"
                    required
                    value={startsAt}
                    disabled={pending}
                    data-testid={`${testId}-start`}
                    aria-required
                    {...fieldProps('startsAt', windowHelp ? `${ids}-window-help` : undefined)}
                    onChange={(event) => {
                      setStartsAt(event.target.value)
                      edited()
                    }}
                  />
                  {fieldProblem('startsAt')}
                </div>
                <div className="flex flex-col gap-1">
                  <Label htmlFor={`${ids}-end`}>
                    {t('facilities.maintenance.fields.endsAt')}
                    <RequiredMark />
                  </Label>
                  <Input
                    id={`${ids}-end`}
                    type="datetime-local"
                    className="min-h-11"
                    required
                    value={endsAt}
                    disabled={pending}
                    data-testid={`${testId}-end`}
                    aria-required
                    {...fieldProps('endsAt', windowHelp ? `${ids}-window-help` : undefined)}
                    onChange={(event) => {
                      setEndsAt(event.target.value)
                      edited()
                    }}
                  />
                  {fieldProblem('endsAt')}
                </div>
              </div>
              <p id={`${ids}-window-help`} className="text-muted-foreground text-xs">
                {windowHelp ?? t('facilities.maintenance.fields.window.help')}
              </p>
            </div>
          ) : null}

          {usesDue ? (
            <div className="flex flex-col gap-1">
              <Label htmlFor={`${ids}-due`}>
                {t('facilities.maintenance.fields.dueDate')}
                <RequiredMark />
              </Label>
              <Input
                id={`${ids}-due`}
                type="date"
                className="min-h-11 sm:w-60"
                required
                value={dueDate}
                disabled={pending}
                data-testid={`${testId}-due`}
                aria-required
                {...fieldProps('dueDate')}
                onChange={(event) => {
                  setDueDate(event.target.value)
                  edited()
                }}
              />
              {fieldProblem('dueDate')}
            </div>
          ) : null}

          {!windowOnly && scheduleType === 'date_recurring' ? (
            <div className="flex flex-col gap-1">
              <span id={`${ids}-every`} className="text-sm font-medium">
                {t('facilities.maintenance.fields.repeat')}
              </span>
              <div className="grid grid-cols-2 gap-3 sm:flex sm:items-end">
                <div className="flex flex-col gap-1">
                  <Label htmlFor={`${ids}-interval`}>
                    {t('facilities.maintenance.fields.interval')}
                    <RequiredMark />
                  </Label>
                  <Input
                    id={`${ids}-interval`}
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={MAX_RECURRENCE_INTERVAL}
                    className="min-h-11 sm:w-28"
                    value={intervalText}
                    disabled={pending}
                    data-testid={`${testId}-interval`}
                    aria-required
                    {...fieldProps('recurrenceRule')}
                    onChange={(event) => {
                      setIntervalText(event.target.value)
                      edited()
                    }}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <Label htmlFor={`${ids}-freq`}>{t('facilities.maintenance.fields.unit')}</Label>
                  <Select
                    value={freq}
                    disabled={pending}
                    onValueChange={(next: string) => {
                      setFreq(isOne(RECURRENCE_FREQUENCIES, next, 'YEARLY'))
                      edited()
                    }}
                  >
                    <SelectTrigger id={`${ids}-freq`} className="min-h-11 sm:w-44" data-testid={`${testId}-freq`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {RECURRENCE_FREQUENCIES.map((entry) => (
                        <SelectItem key={entry} value={entry}>
                          {t(`facilities.maintenance.unit.${entry}`)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              {fieldProblem('recurrenceRule')}
            </div>
          ) : null}

          {!windowOnly && scheduleType === 'usage_hours' ? (
            <div className="flex flex-col gap-1">
              <Label htmlFor={`${ids}-threshold`}>
                {t('facilities.maintenance.fields.usageHoursThreshold')}
                <RequiredMark />
              </Label>
              <Input
                id={`${ids}-threshold`}
                type="number"
                inputMode="numeric"
                min={1}
                max={MAX_USAGE_HOURS_THRESHOLD}
                className="min-h-11 sm:w-40"
                value={threshold}
                disabled={pending}
                data-testid={`${testId}-threshold`}
                aria-required
                {...fieldProps('usageHoursThreshold', `${ids}-threshold-help`)}
                onChange={(event) => {
                  setThreshold(event.target.value)
                  edited()
                }}
              />
              <p id={`${ids}-threshold-help`} className="text-muted-foreground text-xs">
                {t('facilities.maintenance.fields.usageHoursThreshold.help')}
              </p>
              {fieldProblem('usageHoursThreshold')}
            </div>
          ) : null}

          {windowOnly ? null : (
            <div className="flex flex-col gap-1">
              <Label htmlFor={`${ids}-cost`}>{t('facilities.maintenance.fields.cost')}</Label>
              <Input
                id={`${ids}-cost`}
                inputMode="decimal"
                className="min-h-11 sm:w-40"
                value={cost}
                disabled={pending}
                data-testid={`${testId}-cost`}
                {...fieldProps('cost')}
                onChange={(event) => {
                  setCost(event.target.value)
                  edited()
                }}
              />
              {fieldProblem('cost')}
            </div>
          )}

          <div className="flex flex-col gap-1">
            <Label htmlFor={`${ids}-notes`}>{t('facilities.maintenance.fields.notes')}</Label>
            <Textarea
              id={`${ids}-notes`}
              rows={3}
              maxLength={NOTES_MAX_LENGTH}
              value={notes}
              disabled={pending}
              data-testid={`${testId}-notes`}
              {...fieldProps('notes')}
              onChange={(event) => {
                setNotes(event.target.value)
                edited()
              }}
            />
            {fieldProblem('notes')}
          </div>

          {problem ? (
            <p className="text-destructive text-sm" role="alert" data-testid={`${testId}-problem`}>
              {problem}
            </p>
          ) : null}
        </div>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={pending}
            onClick={() => {
              onOpenChange(false)
            }}
          >
            {t('facilities.common.cancel')}
          </Button>
          <Button
            type="button"
            className="min-h-11"
            disabled={pending || (!editing && places.length === 0)}
            data-testid={`${testId}-save`}
            onClick={() => {
              void submit()
            }}
          >
            {pending
              ? t('facilities.common.saving')
              : task
                ? t('facilities.common.save')
                : t('facilities.maintenance.plan.submit')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
