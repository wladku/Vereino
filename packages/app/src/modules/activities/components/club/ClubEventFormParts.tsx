'use client'
// The building blocks the phone forms of a club event and its parts share (club events spec REQ-T12; E14-S05, #380):
// a labelled field with its help and problem (wired through `aria-describedby`), the problem texts, the refusal above
// the sticky bar — with **Try again** after a lost connection, so the form keeps its values — and the sticky submit bar
// above the bottom navigation (as the coach's new-event form). Required fields (#1331): a required field shows the `*`
// of `RequiredMark` and its control carries `aria-required`; a failed save lists the problems at the top
// (`ErrorSummary`), marks each field (`fieldProblemProps`, the message under it from `FieldErrorMessage`) and moves the
// focus to the first one (`focusFirstProblem` of `@vereino/ui`). A missing value says which field it is.
import type * as React from 'react'
import Link from 'next/link'
import { Alert } from '@open-mercato/ui/primitives/alert'
import { Button } from '@open-mercato/ui/primitives/button'
import { Label } from '@open-mercato/ui/primitives/label'
import { FieldErrorMessage, RequiredMark, fieldProblemProps, problemOf, type FieldProblem } from '@vereino/ui'
import type { DraftProblem } from '../../lib/member-club-event'
import type { Translate } from './club-client'

/** The fields of the phone forms that can be missing, each with its own message (#1331). */
export type RequiredDraftField =
  | 'name'
  | 'sectionId'
  | 'placeId'
  | 'venueName'
  | 'venueAddress'
  | 'title'
  | 'date'
  | 'startTime'
  | 'endTime'
  | 'groupId'
  | 'type'

const REQUIRED_KEYS: Record<RequiredDraftField, string> = {
  name: 'activities.club.event.required.name',
  sectionId: 'activities.club.event.required.sectionId',
  placeId: 'activities.club.event.required.placeId',
  venueName: 'activities.club.event.required.venueName',
  venueAddress: 'activities.club.event.required.venueAddress',
  title: 'activities.club.event.required.title',
  date: 'activities.club.event.required.date',
  startTime: 'activities.club.event.required.startTime',
  endTime: 'activities.club.event.required.endTime',
  groupId: 'activities.club.event.required.groupId',
  type: 'activities.club.event.required.type',
}

/**
 * The message of a draft problem: a missing value names its field, a wrong one names the field's label; a deadline
 * with only its day or only its time (the session edit form) asks for both.
 */
export function draftProblemMessage(
  t: Translate,
  field: string,
  problem: DraftProblem | 'incomplete',
  label: string,
): string {
  if (problem === 'required' && field in REQUIRED_KEYS) return t(REQUIRED_KEYS[field as RequiredDraftField])
  if (problem === 'endBeforeStart') return t('activities.club.event.problems.endBeforeStart')
  if (problem === 'incomplete') return t('activities.occurrences.fields.confirmBy.incomplete')
  return t('activities.club.event.problems.invalidField', { field: label })
}

/** The ids of a field's control and help under the form's `useId` prefix (the problem's id is `fieldErrorId`). */
export function fieldIds(prefix: string, field: string) {
  return { control: `${prefix}-${field}`, help: `${prefix}-${field}-help` }
}

/**
 * The form's problems in reading order (`order` lists the draft's fields), as the summary and the fields show them:
 * each keyed by its control's id.
 */
export function orderedProblems(
  prefix: string,
  order: readonly string[],
  problems: Partial<Record<string, string>>,
): FieldProblem[] {
  return order.flatMap((field) => {
    const message = problems[field]
    return message ? [{ fieldId: fieldIds(prefix, field).control, message }] : []
  })
}

/** The id and ARIA of a control: required when marked so, invalid and described by its problem when it has one. */
export function controlProps(
  prefix: string,
  field: string,
  { help, required, problems }: { help: boolean; required?: boolean; problems: readonly FieldProblem[] },
) {
  const ids = fieldIds(prefix, field)
  return {
    id: ids.control,
    ...(required ? { 'aria-required': true as const } : {}),
    ...fieldProblemProps(problems, ids.control, help ? ids.help : undefined),
  }
}

export function MemberField({
  prefix,
  field,
  label,
  help,
  required,
  problems,
  children,
}: {
  prefix: string
  field: string
  label: string
  help?: string
  /** Shows the `*` after the label; the control itself carries `aria-required` (`controlProps`). */
  required?: boolean
  problems: readonly FieldProblem[]
  children: React.ReactNode
}) {
  const ids = fieldIds(prefix, field)
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={ids.control} id={`${ids.control}-label`}>
        {label}
        {required ? <RequiredMark /> : null}
      </Label>
      {children}
      {help ? (
        <p id={ids.help} className="text-muted-foreground text-sm">
          {help}
        </p>
      ) : null}
      <FieldErrorMessage
        fieldId={ids.control}
        message={problemOf(problems, ids.control)}
        data-testid="club-event-form-problem"
      />
    </div>
  )
}

/** The form's refusal; after a lost connection it offers **Try again** (the values stay in the form). */
export function FormError({
  error,
  offline,
  pending,
  onRetry,
  t,
}: {
  error: string | null
  offline: boolean
  pending: boolean
  onRetry: () => void
  t: Translate
}) {
  if (!error) return null
  return (
    <Alert style="light" status="error" data-testid="club-event-form-error">
      <div className="flex flex-col gap-2">
        <p>{error}</p>
        {offline ? (
          <div>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={pending}
              data-testid="club-event-form-retry"
              onClick={onRetry}
            >
              {t('activities.clubEvents.club.form.retry')}
            </Button>
          </div>
        ) : null}
      </div>
    </Alert>
  )
}

/** The submit bar: in view above the fixed bottom navigation on a phone, inline from `sm`. */
export function StickyActions({
  submitLabel,
  savingLabel,
  pending,
  cancelHref,
  t,
}: {
  submitLabel: string
  savingLabel: string
  pending: boolean
  cancelHref: string
  t: Translate
}) {
  return (
    <div
      className="bg-background sticky bottom-(--member-nav-height) z-30 -mx-4 flex flex-wrap gap-2 border-t px-4 py-3 sm:static sm:mx-0 sm:border-0 sm:p-0"
      data-testid="club-event-form-actions"
    >
      <Button
        type="submit"
        className="min-h-11 flex-1 sm:flex-none"
        disabled={pending}
        data-testid="club-event-form-submit"
      >
        {pending ? savingLabel : submitLabel}
      </Button>
      <Button asChild variant="outline" className="min-h-11 flex-1 sm:flex-none">
        <Link href={cancelHref}>{t('activities.common.cancel')}</Link>
      </Button>
    </div>
  )
}
