'use client'
// The club kinds of the slot dialog (facilities parity spec `SlotDialog`, DD-R04, DD-R05; README M-11; #277), the bodies
// of the former "Book" dialog (#123). "For a group": one of the user's own groups, the type (those of the group's
// discipline, `slotEventTypes`; #1710), the name (at least 3 characters) and the invited teams, posted to `POST /api/activities/events` as a home event on the chosen place.
// "General purpose": a purpose of 3–120 characters and a section, posted to `POST /api/facilities/internal-bookings`.
// A 409 lists the colliding entries ("from–to label"); a group event outside the place's opening hours shows the
// refusal with the day's hours at the start field (409 `event_place_closed`, REQ-R19, #288); the success message adds
// how many held requests the booking superseded (`ui.slotModal.supersededN`). Required fields (#1331): the group, the
// name, the purpose and the section carry `*` and `aria-required`; a save with a missing or wrong field reports the
// problems (the dialog's first) to the dialog, marks the body's own fields and focuses the first one. New app style
// (coach-booking mockup, phase 3; #2164): the event type and the teams are option cards whose chosen card has a
// `--primary` border (DD-VS06); the group stays a select, so its control and test id are unchanged. `refresh:` only.
import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { Checkbox } from '@open-mercato/ui/primitives/checkbox'
import { Input } from '@open-mercato/ui/primitives/input'
import { Label } from '@open-mercato/ui/primitives/label'
import { Radio, RadioGroup } from '@open-mercato/ui/primitives/radio'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@open-mercato/ui/primitives/select'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import {
  FieldErrorMessage,
  RequiredMark,
  fieldProblemProps,
  focusField,
  focusFirstProblem,
  problemOf,
  withServerProblem,
  type FieldProblem,
} from '@vereino/ui'
import type { EventGroupOption } from '../../../activities/lib/member-event'
import { slotEventType, slotEventTypes } from '../../lib/slot'
import {
  PURPOSE_MAX,
  PURPOSE_MIN,
  bookingConflicts,
  bookingErrorMessage,
  createGroupEvent,
  createInternalBooking,
  externalTeams,
  useBookingSections,
  type Translate,
  type WriteResult,
} from '../club-places/places-client'
import { bookingCollisionLines, eventCollisionLines, isScheduleConflicts } from './slot-client'
import { useReportedProblems } from './slot-problems'
import type { SlotBodyProps } from './slot-types'

/** A group event's name: at least 3 characters (`ui.slotModal.errName`), at most 200. */
const NAME_MIN = 3
const NAME_MAX = 200

/** What the success message names: the place, the date and the times as the user sees them. */
export type SlotText = { place: string; date: string; start: string; end: string }

/** " Superseded 2 external requests." — empty when none. */
export function supersededText(t: Translate, locale: string, count: number): string {
  if (count <= 0) return ''
  const form = new Intl.PluralRules(locale).select(count)
  const plural = form === 'one' || form === 'few' || form === 'many' ? form : 'other'
  return ` ${t(`facilities.slot.supersededN.${plural}`, { n: count })}`
}

function useTeams(enabled: boolean) {
  return useQuery({
    queryKey: ['facilities-group-event-teams'],
    enabled,
    queryFn: () => externalTeams().catch(() => []),
  })
}

/** The collisions or the coded message of a refused club write. */
function reportRefusal(
  t: Translate,
  result: WriteResult,
  timeZone: string,
  report: SlotBodyProps['report'],
  fallback: string,
): void {
  if (isScheduleConflicts(result.answer.conflicts)) {
    report.collisions(eventCollisionLines(t, result.answer.conflicts, timeZone))
    return
  }
  const found = bookingConflicts(result.answer)
  if (result.status === 409 && found.length > 0) {
    report.collisions(bookingCollisionLines(t, found, timeZone))
    return
  }
  report.problem(fallback)
}

export function GroupBody({
  formId,
  placeId,
  startsAt,
  endsAt,
  timeZone,
  disabled,
  slotProblems,
  report,
  onDone,
  groups,
  heldRequests,
  slot,
}: SlotBodyProps & { groups: readonly EventGroupOption[]; heldRequests: number; slot: SlotText }) {
  const t = useT()
  const locale = useLocale()
  const id = React.useId()
  const [chosenGroupId, setGroupId] = React.useState('')
  const [type, setType] = React.useState<string>('tournament')
  const [name, setName] = React.useState('')
  const [teamIds, setTeamIds] = React.useState<string[]>([])
  // A failed save turns the field marks on; from then on they follow the typing (#1331).
  const [attempted, setAttempted] = React.useState(false)
  const teams = useTeams(true)
  // A single group, or the first team, is chosen for the user.
  const groupId =
    chosenGroupId ||
    (groups.length === 1 ? (groups[0]?.id ?? '') : (groups.find((group) => group.kind === 'team')?.id ?? ''))
  // The types follow the chosen group's discipline (#1710); a type the group is not offered falls back, and a new
  // group resets the type when the current one is no longer offered.
  const typesOf = (id: string) => slotEventTypes(groups.find((group) => group.id === id)?.discipline)
  const offeredTypes = typesOf(groupId)
  const eventType = slotEventType(type, offeredTypes)
  const chooseGroup = (next: string) => {
    setGroupId(next)
    setType(slotEventType(eventType, typesOf(next)))
  }

  const fieldIds = { groupId: `${id}-groupId`, name: `${id}-name` }
  /** What is missing or wrong, the dialog's fields first, in the order of the fields. */
  const ownProblems = (): FieldProblem[] => [
    ...slotProblems,
    ...(groupId ? [] : [{ fieldId: fieldIds.groupId, message: t('facilities.slot.required.group') }]),
    ...(name.trim().length < NAME_MIN ? [{ fieldId: fieldIds.name, message: t('facilities.slot.errors.name') }] : []),
  ]
  const problems = attempted ? ownProblems() : []
  useReportedProblems(report, problems)

  const submit = async () => {
    report.collisions(null)
    report.problem(null)
    const missing = ownProblems()
    if (missing.length > 0) {
      setAttempted(true)
      focusFirstProblem(missing)
      return
    }
    if (!startsAt || !endsAt) {
      report.problem(t('facilities.slot.errors.times'))
      return
    }
    report.pending(true)
    const result = await createGroupEvent({
      groupId,
      type: eventType,
      name: name.trim(),
      placeId,
      startsAt,
      endsAt,
      invitedExternalTeamIds: [...new Set(teamIds)],
      description: null,
    })
    report.pending(false)
    if (result.ok) {
      const group = groups.find((entry) => entry.id === groupId)?.name ?? ''
      await onDone(
        `${t('facilities.slot.saved.group', { name: name.trim(), ...slot, group })}${supersededText(t, locale, heldRequests)}`,
      )
      return
    }
    const message = typeof result.answer.error === 'string' && result.status === 422 ? result.answer.error : null
    // Outside the place's opening hours (REQ-R19): the message with the day's hours stands at the start field.
    if (result.answer.code === 'event_place_closed') {
      const text = typeof result.answer.error === 'string' ? result.answer.error : t('facilities.places.errors.book')
      report.startIssues([{ code: result.answer.code, text, conflicts: [] }])
      report.problem(t('facilities.places.errors.book'))
      return
    }
    reportRefusal(
      t,
      result,
      timeZone,
      report,
      result.status === 403 ? t('facilities.places.errors.denied') : (message ?? t('facilities.places.errors.book')),
    )
  }

  const teamList = teams.data ?? []

  return (
    <form
      id={formId}
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <Label htmlFor={fieldIds.groupId}>
            {t('facilities.places.book.group')}
            <RequiredMark />
          </Label>
          <Select value={groupId} onValueChange={chooseGroup} disabled={disabled}>
            <SelectTrigger
              id={fieldIds.groupId}
              className="min-h-11 w-full"
              aria-required
              {...fieldProblemProps(problems, fieldIds.groupId)}
              data-testid="facilities-slot-group"
            >
              <SelectValue placeholder={t('facilities.places.book.chooseGroup')} />
            </SelectTrigger>
            <SelectContent>
              {groups.map((group) => (
                <SelectItem key={group.id} value={group.id}>
                  {group.sectionName ? `${group.name} · ${group.sectionName}` : group.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FieldErrorMessage
            fieldId={fieldIds.groupId}
            message={problemOf(problems, fieldIds.groupId)}
            data-testid="facilities-slot-group-error"
          />
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend id={`${id}-type`} className="mb-1 text-sm font-medium">
            {t('facilities.places.book.type')}
          </legend>
          <RadioGroup
            aria-labelledby={`${id}-type`}
            className="flex flex-col gap-2 sm:flex-row"
            value={eventType}
            onValueChange={setType}
            disabled={disabled}
            data-testid="facilities-slot-type"
          >
            {offeredTypes.map((entry) => (
              <label
                key={entry}
                htmlFor={`${id}-type-${entry}`}
                className="refresh:rounded-card refresh:border-2 refresh:bg-card refresh:has-aria-checked:border-primary flex min-h-11 cursor-pointer items-center gap-3 rounded-md border px-3 py-2"
              >
                <Radio id={`${id}-type-${entry}`} value={entry} />
                <span className="text-sm font-medium">{t(`facilities.places.book.type.${entry}`)}</span>
              </label>
            ))}
          </RadioGroup>
        </fieldset>
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={fieldIds.name}>
          {t('facilities.places.book.name')}
          <RequiredMark />
        </Label>
        <Input
          id={fieldIds.name}
          className="min-h-11"
          value={name}
          maxLength={NAME_MAX}
          disabled={disabled}
          aria-required
          {...fieldProblemProps(problems, fieldIds.name)}
          onChange={(event) => {
            setName(event.target.value)
          }}
          data-testid="facilities-slot-name"
        />
        <FieldErrorMessage
          fieldId={fieldIds.name}
          message={problemOf(problems, fieldIds.name)}
          data-testid="facilities-slot-name-error"
        />
      </div>
      {teamList.length > 0 ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-medium">{t('facilities.places.book.teams')}</legend>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {teamList.map((team) => {
              const checkboxId = `${id}-team-${team.value}`
              return (
                <label
                  key={team.value}
                  htmlFor={checkboxId}
                  className="refresh:rounded-card refresh:border-2 refresh:bg-card refresh:has-aria-checked:border-primary flex min-h-11 cursor-pointer items-center gap-3 rounded-md border px-3 py-2"
                >
                  <Checkbox
                    id={checkboxId}
                    checked={teamIds.includes(team.value)}
                    disabled={disabled}
                    onCheckedChange={(value) => {
                      setTeamIds((current) =>
                        value === true ? [...current, team.value] : current.filter((entry) => entry !== team.value),
                      )
                    }}
                  />
                  <span className="text-sm break-words">{team.label}</span>
                </label>
              )
            })}
          </div>
        </fieldset>
      ) : null}
    </form>
  )
}

export function GeneralBody({
  formId,
  placeId,
  startsAt,
  endsAt,
  timeZone,
  disabled,
  slotProblems,
  report,
  onDone,
  slot,
}: SlotBodyProps & { slot: SlotText }) {
  const t = useT()
  const locale = useLocale()
  const id = React.useId()
  const [purpose, setPurpose] = React.useState('')
  const [chosenSectionId, setSectionId] = React.useState('')
  // A failed save turns the field marks on; from then on they follow the typing (#1331).
  const [attempted, setAttempted] = React.useState(false)
  const [serverProblem, setServerProblem] = React.useState<FieldProblem | null>(null)
  const sections = useBookingSections(true)
  // The first section (the coordinated ones come first) is chosen for the user.
  const sectionId = chosenSectionId || (sections.data?.[0]?.id ?? '')
  const fieldIds = { purpose: `${id}-purpose`, sectionId: `${id}-sectionId` }
  const trimmed = purpose.trim()

  /** What is missing or wrong, the dialog's fields first, in the order of the fields. */
  const ownProblems = (): FieldProblem[] => [
    ...slotProblems,
    ...(trimmed.length < PURPOSE_MIN || trimmed.length > PURPOSE_MAX
      ? [{ fieldId: fieldIds.purpose, message: t('facilities.slot.errors.purpose') }]
      : []),
    ...(sectionId ? [] : [{ fieldId: fieldIds.sectionId, message: t('facilities.slot.required.section') }]),
  ]
  const problems = withServerProblem(attempted ? ownProblems() : [], serverProblem, [
    ...slotProblems.map((entry) => entry.fieldId),
    fieldIds.purpose,
    fieldIds.sectionId,
  ])
  useReportedProblems(report, problems)

  // The field a refusal named takes the focus once the request is over: while it runs, the inputs are disabled.
  const pendingFocus = React.useRef<string | null>(null)
  React.useEffect(() => {
    if (disabled || !pendingFocus.current) return
    focusField(pendingFocus.current)
    pendingFocus.current = null
  }, [disabled, serverProblem])

  /** A refusal that names a field of the body: shown there and in the dialog's list, with the focus on it. */
  const refuseAt = (fieldId: string, message: string) => {
    setServerProblem({ fieldId, message })
    pendingFocus.current = fieldId
  }

  const submit = async () => {
    report.collisions(null)
    report.problem(null)
    setServerProblem(null)
    const missing = ownProblems()
    if (missing.length > 0) {
      setAttempted(true)
      focusFirstProblem(missing)
      return
    }
    if (!startsAt || !endsAt) {
      report.problem(t('facilities.slot.errors.times'))
      return
    }
    report.pending(true)
    const result = await createInternalBooking({ placeId, startsAt, endsAt, sectionId, purpose: trimmed })
    report.pending(false)
    if (result.ok) {
      const supersededIds = (result.answer as { supersededRequestIds?: unknown }).supersededRequestIds
      const superseded = Array.isArray(supersededIds) ? supersededIds.length : 0
      await onDone(`${t('facilities.slot.saved.general', slot)}${supersededText(t, locale, superseded)}`)
      return
    }
    if (result.status === 400) refuseAt(fieldIds.purpose, t('facilities.slot.errors.purpose'))
    if (result.answer.code === 'booking_section_invalid') {
      refuseAt(fieldIds.sectionId, t('facilities.places.errors.section'))
    }
    if (result.answer.code === 'place_closed' || result.answer.code === 'maintenance_scheduled') {
      report.startIssues([{ code: result.answer.code, text: bookingErrorMessage(t, result), conflicts: [] }])
      report.problem(t('facilities.rentals.errors.refused'))
      return
    }
    reportRefusal(t, result, timeZone, report, bookingErrorMessage(t, result))
  }

  return (
    <form
      id={formId}
      className="flex flex-col gap-4"
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
    >
      <div className="flex flex-col gap-1">
        <Label htmlFor={fieldIds.purpose}>
          {t('facilities.places.book.purpose')}
          <RequiredMark />
        </Label>
        <Input
          id={fieldIds.purpose}
          className="min-h-11"
          value={purpose}
          maxLength={PURPOSE_MAX}
          disabled={disabled}
          placeholder={t('facilities.slot.purposePlaceholder')}
          aria-required
          {...fieldProblemProps(problems, fieldIds.purpose, `${id}-purpose-help`)}
          onChange={(event) => {
            setPurpose(event.target.value)
            setServerProblem(null)
          }}
          data-testid="facilities-slot-purpose"
        />
        <p id={`${id}-purpose-help`} className="text-muted-foreground text-xs">
          {t('facilities.places.book.purposeHelp', { min: PURPOSE_MIN, max: PURPOSE_MAX })}
        </p>
        <FieldErrorMessage
          fieldId={fieldIds.purpose}
          message={problemOf(problems, fieldIds.purpose)}
          data-testid="facilities-slot-purpose-error"
        />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={fieldIds.sectionId}>
          {t('facilities.places.book.section')}
          <RequiredMark />
        </Label>
        <Select
          value={sectionId}
          onValueChange={(next: string) => {
            setSectionId(next)
            setServerProblem(null)
          }}
          disabled={disabled}
        >
          <SelectTrigger
            id={fieldIds.sectionId}
            className="min-h-11 w-full"
            aria-required
            {...fieldProblemProps(problems, fieldIds.sectionId)}
            data-testid="facilities-slot-section"
          >
            <SelectValue placeholder={t('facilities.places.book.chooseSection')} />
          </SelectTrigger>
          <SelectContent>
            {(sections.data ?? []).map((section) => (
              <SelectItem key={section.id} value={section.id}>
                {section.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {sections.isError ? <p className="text-destructive text-sm">{t('facilities.places.errors.options')}</p> : null}
        <FieldErrorMessage
          fieldId={fieldIds.sectionId}
          message={problemOf(problems, fieldIds.sectionId)}
          data-testid="facilities-slot-section-error"
        />
      </div>
    </form>
  )
}
