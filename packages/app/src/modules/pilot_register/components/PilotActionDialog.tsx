'use client'
// The operator's action dialogs on a club's pilot (pilot register spec *UI* → Club pilot, *Behavior*; REQ-PR05; #993):
// Mark as paid (first paid month, agreed tier, optional reason), Extend (months, reason), Mark as ended (reason) and Edit
// (start, length, first paid month, agreed tier, counted, status, note, reason). Every write sends the row's
// `updatedAt`; a 409 `version_conflict` closes the dialog and reloads the row. The reason field takes the focus, Esc
// closes, Enter in a single-line field confirms. Mark as paid requires the agreed tier: an empty tier, or a 400 whose
// validation details name it, shows a message on the field (#999). The staging pilot action (operator usage
// statistics, #1396) marks a not counted row as a staging pilot, or removes the mark, with a required reason; a 409
// `staging_pilot_not_allowed` shows the reason of the refusal in the dialog. Required fields carry `RequiredMark` and
// `aria-required`; a failed check lists the problems in `ErrorSummary`, marks each field and moves the focus (#1331).
import * as React from 'react'
import { Button } from '@open-mercato/ui/primitives/button'
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@open-mercato/ui/primitives/dialog'
import { Input } from '@open-mercato/ui/primitives/input'
import { Label } from '@open-mercato/ui/primitives/label'
import { Textarea } from '@open-mercato/ui/primitives/textarea'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import {
  ErrorSummary,
  FieldErrorMessage,
  RequiredMark,
  RequiredNote,
  fieldProblemProps,
  focusFirstProblem,
  problemOf,
  type FieldProblem,
} from '@vereino/ui'
import { DialogContent } from '@/components/ui/dialog'
import { CORRECTABLE_STATUSES } from '../lib/status'
import { invalidFields, missingFields } from '../lib/dialog-fields'
import { errorCode, sendPilotAction, type PilotAction, type PilotDetail } from './pilot-client'

type Values = {
  reason: string
  firstPaidMonth: string
  agreedTierLabel: string
  months: string
  startDate: string
  lengthMonths: string
  counted: boolean
  status: string
  note: string
}

function initialValues(pilot: PilotDetail): Values {
  return {
    reason: '',
    firstPaidMonth: pilot.firstPaidMonth?.slice(0, 7) ?? '',
    agreedTierLabel: pilot.agreedTierLabel ?? pilot.latestTier ?? '',
    months: '1',
    startDate: pilot.startDate ?? '',
    lengthMonths: String(pilot.lengthMonths),
    counted: pilot.counted,
    status: '',
    note: pilot.note ?? '',
  }
}

/** `YYYY-MM` of a month input as the first day of that month. */
function monthStart(value: string): string | null {
  return /^\d{4}-\d{2}$/.test(value) ? `${value}-01` : null
}

/** The request body of `action` with the changed fields only (an edit sends nothing it did not change). */
export function actionBody(action: PilotAction, values: Values, pilot: PilotDetail): Record<string, unknown> {
  const base = { updatedAt: pilot.updatedAt }
  const reason = values.reason.trim()
  if (action === 'mark-paid') {
    return {
      ...base,
      firstPaidMonth: monthStart(values.firstPaidMonth),
      agreedTierLabel: values.agreedTierLabel.trim(),
      ...(reason ? { reason } : {}),
    }
  }
  if (action === 'extend') return { ...base, months: Number(values.months), reason }
  if (action === 'end') return { ...base, reason }
  if (action === 'staging-pilot') return { ...base, stagingPilot: !pilot.stagingPilot, reason }
  const body: Record<string, unknown> = { ...base, reason }
  if (values.startDate && values.startDate !== (pilot.startDate ?? '')) body.startDate = values.startDate
  if (Number(values.lengthMonths) !== pilot.lengthMonths) body.lengthMonths = Number(values.lengthMonths)
  const month = monthStart(values.firstPaidMonth)
  if (month && month !== pilot.firstPaidMonth) body.firstPaidMonth = month
  const tier = values.agreedTierLabel.trim()
  if (tier !== (pilot.agreedTierLabel ?? '')) body.agreedTierLabel = tier === '' ? null : tier
  if (values.counted !== pilot.counted) body.counted = values.counted
  if (values.status) body.status = values.status
  if (values.note.trim() !== (pilot.note ?? '')) body.note = values.note.trim() === '' ? null : values.note.trim()
  return body
}

const TIER_FIELD = 'pilot-agreed-tier'
const REASON_FIELD = 'pilot-reason'

/** The i18n prefix of an action: the staging pilot action reads "Remove the mark" on a marked row. */
export function actionPrefix(action: PilotAction, pilot: PilotDetail): string {
  if (action === 'staging-pilot' && pilot.stagingPilot) return 'pilot_register.actions.unmark-staging-pilot'
  return `pilot_register.actions.${action}`
}

type Props = {
  action: PilotAction | null
  pilot: PilotDetail
  onClose: () => void
  /** After a write or a version conflict: the page reloads the row and its history. */
  onChanged: () => Promise<void> | void
}

export function PilotActionDialog({ action, pilot, onClose, onChanged }: Props) {
  const t = useT()
  const [values, setValues] = React.useState<Values>(() => initialValues(pilot))
  const [pending, setPending] = React.useState(false)
  const [problem, setProblem] = React.useState<string | null>(null)
  const [tierError, setTierError] = React.useState<string | null>(null)
  const [reasonMissing, setReasonMissing] = React.useState<string | null>(null)
  const reasonRef = React.useRef<HTMLInputElement>(null)
  const [openedFor, setOpenedFor] = React.useState<PilotAction | null>(null)
  if (openedFor !== action) {
    setOpenedFor(action)
    setValues(initialValues(pilot))
    setProblem(null)
    setTierError(null)
    setReasonMissing(null)
  }
  if (!action) return null
  const prefix = actionPrefix(action, pilot)
  const reasonRequired = action !== 'mark-paid'
  const problems: FieldProblem[] = [
    ...(tierError ? [{ fieldId: TIER_FIELD, message: tierError }] : []),
    ...(reasonMissing ? [{ fieldId: REASON_FIELD, message: reasonMissing }] : []),
  ]
  const set = <K extends keyof Values>(key: K, value: Values[K]) => {
    setValues((current) => ({ ...current, [key]: value }))
  }

  const submit = async () => {
    const missing = missingFields(action, values)
    const tier = missing.includes('agreedTierLabel') ? t('pilot_register.dialog.tierRequired') : null
    const reason = missing.includes('reason') ? t('pilot_register.dialog.reasonRequired') : null
    setTierError(tier)
    setReasonMissing(reason)
    setProblem(null)
    if (missing.length > 0) {
      focusFirstProblem([
        ...(tier ? [{ fieldId: TIER_FIELD, message: tier }] : []),
        ...(reason ? [{ fieldId: REASON_FIELD, message: reason }] : []),
      ])
      return
    }
    setPending(true)
    try {
      await sendPilotAction(pilot.id, action, actionBody(action, values, pilot))
      flash(t(`${prefix}.done`), 'success')
      onClose()
      await onChanged()
    } catch (error: unknown) {
      const code = errorCode(error)
      if (code === 'version_conflict') {
        flash(t('pilot_register.errors.version_conflict'), 'error')
        onClose()
        await onChanged()
      } else if (invalidFields(error).includes('agreedTierLabel')) {
        setTierError(t('pilot_register.dialog.tierRequired'))
      } else {
        setProblem(
          code
            ? t(`pilot_register.errors.${code}`, error instanceof Error ? error.message : code)
            : t('pilot_register.errors.save'),
        )
      }
    } finally {
      setPending(false)
    }
  }
  const onEnter = (event: React.KeyboardEvent) => {
    if (event.key === 'Enter' && !(event.target instanceof HTMLTextAreaElement)) {
      event.preventDefault()
      void submit()
    }
  }
  const field = (id: string, label: string, control: React.ReactNode, required = false) => (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>
        {label}
        {required ? <RequiredMark srLabel={t('foundation.forms.required')} /> : null}
      </Label>
      {control}
    </div>
  )

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent
        closeAriaLabel={t('pilot_register.dialog.close')}
        data-testid={`pilot-dialog-${action}`}
        onKeyDown={onEnter}
        onOpenAutoFocus={(event) => {
          // The reason field takes the focus (spec *Detail actions*): every action is recorded with it.
          event.preventDefault()
          reasonRef.current?.focus()
        }}
      >
        <DialogHeader>
          <DialogTitle>{t(`${prefix}.title`)}</DialogTitle>
          <DialogDescription>{t(`${prefix}.description`, { club: pilot.clubName })}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <ErrorSummary
            title={t('foundation.forms.problemsTitle')}
            problems={problems}
            data-testid="pilot-dialog-problems"
          />
          <RequiredNote text={t('foundation.forms.requiredNote')} />
          {action === 'staging-pilot' ? (
            <p className="text-muted-foreground text-sm" data-testid="pilot-dialog-staging-note">
              {t('pilot_register.stagingPilot.unchanged')}
            </p>
          ) : null}
          {action === 'mark-paid' || action === 'edit'
            ? field(
                'pilot-first-paid-month',
                t('pilot_register.fields.firstPaidMonth'),
                <Input
                  id="pilot-first-paid-month"
                  type="month"
                  value={values.firstPaidMonth}
                  onChange={(event) => {
                    set('firstPaidMonth', event.target.value)
                  }}
                />,
              )
            : null}
          {action === 'mark-paid' || action === 'edit'
            ? field(
                'pilot-agreed-tier',
                t('pilot_register.fields.agreedTier'),
                <>
                  <Input
                    id={TIER_FIELD}
                    maxLength={40}
                    required={action === 'mark-paid'}
                    aria-required={action === 'mark-paid'}
                    {...fieldProblemProps(problems, TIER_FIELD)}
                    value={values.agreedTierLabel}
                    onChange={(event) => {
                      set('agreedTierLabel', event.target.value)
                      setTierError(null)
                    }}
                  />
                  <FieldErrorMessage
                    fieldId={TIER_FIELD}
                    message={problemOf(problems, TIER_FIELD)}
                    data-testid="pilot-dialog-tier-error"
                  />
                </>,
                action === 'mark-paid',
              )
            : null}
          {action === 'extend'
            ? field(
                'pilot-months',
                t('pilot_register.fields.months'),
                <Input
                  id="pilot-months"
                  type="number"
                  min={1}
                  max={12}
                  value={values.months}
                  onChange={(event) => {
                    set('months', event.target.value)
                  }}
                />,
              )
            : null}
          {action === 'edit' ? (
            <>
              {field(
                'pilot-start-date',
                t('pilot_register.fields.startDate'),
                <Input
                  id="pilot-start-date"
                  type="date"
                  value={values.startDate}
                  onChange={(event) => {
                    set('startDate', event.target.value)
                  }}
                />,
              )}
              {field(
                'pilot-length',
                t('pilot_register.fields.lengthMonths'),
                <Input
                  id="pilot-length"
                  type="number"
                  min={1}
                  max={36}
                  value={values.lengthMonths}
                  onChange={(event) => {
                    set('lengthMonths', event.target.value)
                  }}
                />,
              )}
              {field(
                'pilot-status',
                t('pilot_register.fields.status'),
                <select
                  id="pilot-status"
                  className="border-input bg-background h-9 rounded-md border px-3 text-sm"
                  value={values.status}
                  onChange={(event) => {
                    set('status', event.target.value)
                  }}
                >
                  <option value="">{t('pilot_register.fields.statusUnchanged')}</option>
                  {CORRECTABLE_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {t(`pilot_register.status.${status}`)}
                    </option>
                  ))}
                </select>,
              )}
              <label className="flex items-center gap-2 text-sm" htmlFor="pilot-counted">
                <input
                  id="pilot-counted"
                  type="checkbox"
                  className="size-4"
                  checked={values.counted}
                  onChange={(event) => {
                    set('counted', event.target.checked)
                  }}
                />
                {t('pilot_register.fields.counted')}
              </label>
              {field(
                'pilot-note',
                t('pilot_register.fields.note'),
                <Textarea
                  id="pilot-note"
                  maxLength={2000}
                  rows={3}
                  value={values.note}
                  onChange={(event) => {
                    set('note', event.target.value)
                  }}
                />,
              )}
            </>
          ) : null}
          {field(
            REASON_FIELD,
            t(reasonRequired ? 'pilot_register.fields.reason' : 'pilot_register.fields.reasonOptional'),
            <>
              <Input
                id={REASON_FIELD}
                ref={reasonRef}
                maxLength={500}
                required={reasonRequired}
                aria-required={reasonRequired}
                {...fieldProblemProps(problems, REASON_FIELD)}
                value={values.reason}
                onChange={(event) => {
                  set('reason', event.target.value)
                  if (event.target.value.trim() !== '') setReasonMissing(null)
                }}
              />
              <FieldErrorMessage
                fieldId={REASON_FIELD}
                message={problemOf(problems, REASON_FIELD)}
                data-testid="pilot-dialog-error"
              />
            </>,
            reasonRequired,
          )}
          {problem ? (
            <p role="alert" className="text-status-error-text text-sm" data-testid="pilot-dialog-error">
              {problem}
            </p>
          ) : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
            {t('pilot_register.dialog.cancel')}
          </Button>
          <Button type="button" disabled={pending} data-testid="pilot-dialog-submit" onClick={() => void submit()}>
            {t(pending ? 'pilot_register.dialog.saving' : `${prefix}.submit`)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
