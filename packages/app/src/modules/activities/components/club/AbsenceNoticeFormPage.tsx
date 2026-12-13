'use client'
// `/club/absence-notices/new` and `/club/absence-notices/[id]` (absence notices spec *UI*, J-AN01, J-AN05; D-059;
// phase 1, #1420): a guardian, an adult member, a ward with an own account or a coach reports that a person will be
// away — for one session, from–to or until further notice — with a category and an optional note (the warning not to
// write medical details is linked to it). The form previews the sessions it covers; saving returns to where the user
// came from. An open notice can be changed, ended ("back from today") or withdrawn; a stale version shows the shared
// conflict bar. Authorization stays on the routes.
import * as React from 'react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { surfaceRecordConflict } from '@open-mercato/ui/backend/conflicts'
import { ErrorMessage } from '@open-mercato/ui/backend/detail'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { Button } from '@open-mercato/ui/primitives/button'
import { Input } from '@open-mercato/ui/primitives/input'
import { Label } from '@open-mercato/ui/primitives/label'
import { Textarea } from '@open-mercato/ui/primitives/textarea'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { errorCodeOf } from '@vereino/core'
import {
  ErrorSummary,
  FIELD_GROUP_ATTRIBUTE,
  FieldErrorMessage,
  MemberSkeleton,
  RequiredMark,
  RequiredNote,
  StatusTag,
  fieldProblemProps,
  focusFirstProblem,
  useClubToday,
  withServerProblem,
  type FieldProblem,
} from '@vereino/ui'
import { ActivitiesClubFrame } from './ActivitiesClubFrame'
import {
  ABSENCE_CATEGORIES,
  ABSENCE_NOTE_MAX,
  createAbsenceNotice,
  endAbsenceNotice,
  previewAbsenceNotice,
  safeReturnTo,
  shortDate,
  updateAbsenceNotice,
  useAbsenceNotice,
  withdrawAbsenceNotice,
  type AbsenceCategory,
  type AbsenceNoticeDetail,
  type AbsenceNoticeKind,
} from './absence-notice-client'
import { errorText, fullName, type ClubProfile } from './club-client'

type FormState = {
  personId: string
  kind: AbsenceNoticeKind
  occurrenceId: string | null
  startsOn: string
  endsOn: string
  expectedReturnOn: string
  category: AbsenceCategory | null
  note: string
}

const FIELD = {
  person: 'absence-notice-person',
  kind: 'absence-notice-kind',
  startsOn: 'absence-notice-starts',
  endsOn: 'absence-notice-ends',
  expectedReturnOn: 'absence-notice-return',
  category: 'absence-notice-category',
  note: 'absence-notice-note',
} as const

const FIELD_ORDER = Object.values(FIELD)

/** The field a refused save names (422), by error code. */
const CODE_FIELD: Record<string, string> = {
  activities_absence_notice_invalid_range: FIELD.endsOn,
  activities_absence_notice_past_start: FIELD.startsOn,
  activities_absence_notice_note_too_long: FIELD.note,
}

function ownProblems(state: FormState, t: ReturnType<typeof useT>): FieldProblem[] {
  const problems: FieldProblem[] = []
  if (!state.personId)
    problems.push({ fieldId: FIELD.person, message: t('activities.absenceNotices.form.errors.person') })
  if (state.kind !== 'session' && !state.startsOn) {
    problems.push({ fieldId: FIELD.startsOn, message: t('activities.absenceNotices.form.errors.startsOn') })
  }
  if (state.kind === 'range' && !state.endsOn) {
    problems.push({ fieldId: FIELD.endsOn, message: t('activities.absenceNotices.form.errors.endsOn') })
  }
  if (!state.category) {
    problems.push({ fieldId: FIELD.category, message: t('activities.absenceNotices.form.errors.category') })
  }
  if (state.note.length > ABSENCE_NOTE_MAX) {
    problems.push({ fieldId: FIELD.note, message: t('activities.errors.activities_absence_notice_note_too_long') })
  }
  return FIELD_ORDER.flatMap((fieldId) => problems.filter((problem) => problem.fieldId === fieldId))
}

function usePreview(state: FormState) {
  const { personId, kind, occurrenceId, startsOn, endsOn } = state
  const ready =
    Boolean(personId) &&
    (kind === 'session' ? Boolean(occurrenceId) : Boolean(startsOn)) &&
    (kind !== 'range' || Boolean(endsOn))
  const key = JSON.stringify({ personId, kind, occurrenceId, startsOn, endsOn })
  // The preview follows the typing after a short pause (spec: "a debounced read").
  const [debounced, setDebounced] = React.useState(key)
  React.useEffect(() => {
    const timer = setTimeout(() => {
      setDebounced(key)
    }, 300)
    return () => {
      clearTimeout(timer)
    }
  }, [key])
  const query = useQuery({
    queryKey: ['activities-absence-notice-preview', debounced],
    enabled: ready && debounced === key,
    queryFn: () => previewAbsenceNotice(JSON.parse(debounced) as Parameters<typeof previewAbsenceNotice>[0]),
  })
  return { preview: ready ? (query.data ?? null) : null, loading: ready && (query.isFetching || debounced !== key) }
}

function PreviewLine({ state }: { state: FormState }) {
  const t = useT()
  const locale = useLocale()
  const { preview, loading } = usePreview(state)
  let text: string
  if (loading && !preview) text = t('activities.absenceNotices.form.preview.loading')
  else if (!preview) text = t('activities.absenceNotices.form.preview.idle')
  else if (preview.sessions.length === 0) text = t('activities.absenceNotices.form.preview.none')
  else {
    const first = shortDate(preview.sessions[0].occurrenceDate, locale)
    const last = shortDate(preview.sessions[preview.sessions.length - 1].occurrenceDate, locale)
    text = t('activities.absenceNotices.form.preview.count', {
      count: String(preview.sessions.length),
      first,
      last,
    })
  }
  return (
    <div className="flex flex-col gap-1" aria-live="polite" data-testid="absence-notice-preview">
      <p className="text-sm font-medium" data-count={preview ? String(preview.sessions.length) : ''}>
        {text}
      </p>
      {preview && preview.skippedStarted > 0 ? (
        <p className="text-muted-foreground text-xs">
          {t('activities.absenceNotices.form.preview.skipped', { count: String(preview.skippedStarted) })}
        </p>
      ) : null}
    </div>
  )
}

type PersonOption = { id: string; label: string }

function personOptions(profile: ClubProfile, extra: PersonOption | null): PersonOption[] {
  const options: PersonOption[] = [
    ...profile.wards.map((ward) => ({ id: ward.personId, label: fullName(ward) })),
    { id: profile.person.id, label: fullName(profile.person) },
  ]
  if (extra && !options.some((option) => option.id === extra.id)) options.unshift(extra)
  return options
}

function AbsenceNoticeForm({
  profile,
  notice,
  returnTo,
}: {
  profile: ClubProfile
  notice: AbsenceNoticeDetail | null
  returnTo: string
}) {
  const t = useT()
  const locale = useLocale()
  const router = useRouter()
  const queryClient = useQueryClient()
  const search = useSearchParams()
  const today = useClubToday()
  const noteHintId = React.useId()
  const reasonId = React.useId()
  const endHintId = React.useId()
  const notStarted = notice !== null && notice.startsOn >= today
  const presetPerson = notice?.personId ?? search.get('personId') ?? ''
  const presetOccurrence = notice?.occurrenceId ?? search.get('occurrenceId') ?? null
  const extra: PersonOption | null = presetPerson
    ? {
        id: presetPerson,
        label: notice?.personName ?? search.get('name') ?? t('activities.absenceNotices.form.person.other'),
      }
    : null
  const options = personOptions(profile, extra)
  const [state, setState] = React.useState<FormState>(() => ({
    personId: presetPerson || (profile.wards.length === 0 ? profile.person.id : ''),
    kind: notice?.kind ?? (presetOccurrence ? 'session' : 'range'),
    occurrenceId: presetOccurrence,
    startsOn: notice?.startsOn ?? today,
    endsOn: notice?.endsOn ?? today,
    expectedReturnOn: notice?.expectedReturnOn ?? '',
    category: notice?.category ?? null,
    note: notice?.note ?? '',
  }))
  const [submitted, setSubmitted] = React.useState(false)
  const [serverProblem, setServerProblem] = React.useState<FieldProblem | null>(null)
  const [pending, setPending] = React.useState(false)
  const [reason, setReason] = React.useState('')
  const editable = notice === null || notice.status === 'active'
  const own = submitted ? ownProblems(state, t) : []
  // A refused save's problem sits in the fields' reading order (#1331), unless the field has one of its own.
  const problems = withServerProblem(own, serverProblem, FIELD_ORDER)

  const update = (patch: Partial<FormState>) => {
    setState((current) => ({ ...current, ...patch }))
    setServerProblem(null)
  }

  const done = async (message: string) => {
    await queryClient.invalidateQueries({ queryKey: ['activities-absence-notices'] })
    await queryClient.invalidateQueries({ queryKey: ['activities-absence-notice'] })
    flash(message, 'success')
    router.push(returnTo)
  }

  const refused = (error: unknown) => {
    const code = errorCodeOf(error)
    if (
      surfaceRecordConflict(error, t, {
        onRefresh: () => {
          router.refresh()
        },
      })
    )
      return
    const fieldId = code ? CODE_FIELD[code] : undefined
    if (fieldId) {
      const problem = { fieldId, message: errorText(error, t('activities.absenceNotices.form.errors.save')) }
      setServerProblem(problem)
      focusFirstProblem([problem])
      return
    }
    flash(errorText(error, t('activities.absenceNotices.form.errors.save')), 'error')
  }

  const submit = async (event: { preventDefault: () => void }) => {
    event.preventDefault()
    setSubmitted(true)
    const found = ownProblems(state, t)
    if (found.length > 0) {
      focusFirstProblem(found)
      return
    }
    setPending(true)
    try {
      const input = {
        kind: state.kind,
        occurrenceId: state.occurrenceId,
        startsOn: state.startsOn,
        endsOn: state.endsOn,
        expectedReturnOn: state.expectedReturnOn || null,
        category: state.category as AbsenceCategory,
        note: state.note,
      }
      const errorMessage = t('activities.absenceNotices.form.errors.save')
      const result = notice
        ? await updateAbsenceNotice(notice.id, input, notice.updatedAt, errorMessage)
        : await createAbsenceNotice({ ...input, personId: state.personId }, errorMessage)
      await done(
        t(notice ? 'activities.absenceNotices.form.updated' : 'activities.absenceNotices.form.created', {
          count: String(result.coveredSessions.length),
        }),
      )
    } catch (error: unknown) {
      refused(error)
    } finally {
      setPending(false)
    }
  }

  const close = async (action: 'end' | 'withdraw') => {
    if (!notice) return
    setPending(true)
    try {
      const errorMessage = t('activities.absenceNotices.form.errors.save')
      if (action === 'end') await endAbsenceNotice(notice.id, null, notice.updatedAt, errorMessage)
      else await withdrawAbsenceNotice(notice.id, reason, notice.updatedAt, errorMessage)
      await done(
        t(action === 'end' ? 'activities.absenceNotices.form.ended' : 'activities.absenceNotices.form.withdrawn'),
      )
    } catch (error: unknown) {
      refused(error)
    } finally {
      setPending(false)
    }
  }

  const kinds: AbsenceNoticeKind[] = state.occurrenceId ? ['session', 'range', 'open'] : ['range', 'open']
  const personName = options.find((option) => option.id === state.personId)?.label ?? ''

  return (
    <form
      className="flex flex-col gap-5"
      noValidate
      onSubmit={(event) => void submit(event)}
      data-testid="absence-notice-form"
    >
      <h1 className="text-2xl font-semibold">
        {notice ? t('activities.absenceNotices.form.editTitle') : t('activities.absenceNotices.form.title')}
      </h1>
      {notice ? (
        <div className="flex flex-wrap items-center gap-2" data-testid="absence-notice-status">
          <StatusTag status={notice.status === 'active' ? 'success' : 'neutral'}>
            {t(`activities.absenceNotices.status.${notice.status}`)}
          </StatusTag>
          {notice.reportedByName ? (
            <span className="text-muted-foreground text-sm">
              {t('activities.absenceNotices.reportedBy', { name: notice.reportedByName })}
            </span>
          ) : null}
        </div>
      ) : null}
      <ErrorSummary title={t('activities.absenceNotices.form.errors.title')} problems={problems} />
      {editable ? <RequiredNote text={t('foundation.forms.requiredNote')} /> : null}

      <div className="flex flex-col gap-2">
        <Label htmlFor={FIELD.person}>
          {t('activities.absenceNotices.form.person.label')}
          <RequiredMark />
        </Label>
        <select
          id={FIELD.person}
          className="border-input bg-background min-h-11 rounded-md border px-3 text-base"
          value={state.personId}
          disabled={!editable || notice !== null}
          aria-required="true"
          onChange={(event) => {
            update({ personId: event.target.value })
          }}
          {...fieldProblemProps(problems, FIELD.person)}
        >
          <option value="">{t('activities.absenceNotices.form.person.choose')}</option>
          {options.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </select>
        <FieldErrorMessage
          fieldId={FIELD.person}
          message={problems.find((p) => p.fieldId === FIELD.person)?.message ?? null}
        />
      </div>

      <fieldset
        id={FIELD.kind}
        className="flex flex-col gap-2"
        disabled={!editable}
        {...{ [FIELD_GROUP_ATTRIBUTE]: '' }}
      >
        <legend className="mb-1 text-sm font-medium">
          {t('activities.absenceNotices.form.kind.label')}
          <RequiredMark srLabel={t('foundation.forms.required')} />
        </legend>
        {kinds.map((kind) => (
          <label key={kind} className="flex min-h-11 items-center gap-3 rounded-md border px-3">
            <input
              type="radio"
              name="absence-notice-kind"
              value={kind}
              checked={state.kind === kind}
              onChange={() => {
                update({ kind })
              }}
              data-testid={`absence-notice-kind-${kind}`}
            />
            <span>{t(`activities.absenceNotices.kind.${kind}`)}</span>
          </label>
        ))}
      </fieldset>

      {state.kind !== 'session' ? (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor={FIELD.startsOn}>
              {t('activities.absenceNotices.form.startsOn')}
              <RequiredMark />
            </Label>
            <Input
              id={FIELD.startsOn}
              type="date"
              className="min-h-11"
              value={state.startsOn}
              min={notice ? undefined : today}
              disabled={!editable}
              aria-required="true"
              onChange={(event) => {
                update({ startsOn: event.target.value })
              }}
              {...fieldProblemProps(problems, FIELD.startsOn)}
            />
            <FieldErrorMessage
              fieldId={FIELD.startsOn}
              message={problems.find((p) => p.fieldId === FIELD.startsOn)?.message ?? null}
            />
          </div>
          {state.kind === 'range' ? (
            <div className="flex flex-col gap-2">
              <Label htmlFor={FIELD.endsOn}>
                {t('activities.absenceNotices.form.endsOn')}
                <RequiredMark />
              </Label>
              <Input
                id={FIELD.endsOn}
                type="date"
                className="min-h-11"
                value={state.endsOn}
                min={state.startsOn || today}
                disabled={!editable}
                aria-required="true"
                onChange={(event) => {
                  update({ endsOn: event.target.value })
                }}
                {...fieldProblemProps(problems, FIELD.endsOn)}
              />
              <FieldErrorMessage
                fieldId={FIELD.endsOn}
                message={problems.find((p) => p.fieldId === FIELD.endsOn)?.message ?? null}
              />
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <Label htmlFor={FIELD.expectedReturnOn}>{t('activities.absenceNotices.form.expectedReturnOn')}</Label>
              <Input
                id={FIELD.expectedReturnOn}
                type="date"
                className="min-h-11"
                value={state.expectedReturnOn}
                min={state.startsOn || today}
                disabled={!editable}
                onChange={(event) => {
                  update({ expectedReturnOn: event.target.value })
                }}
                {...fieldProblemProps(problems, FIELD.expectedReturnOn)}
              />
              <FieldErrorMessage
                fieldId={FIELD.expectedReturnOn}
                message={problems.find((p) => p.fieldId === FIELD.expectedReturnOn)?.message ?? null}
              />
            </div>
          )}
        </div>
      ) : null}

      <fieldset
        id={FIELD.category}
        className="flex flex-col gap-2"
        disabled={!editable}
        {...fieldProblemProps(problems, FIELD.category)}
        {...{ [FIELD_GROUP_ATTRIBUTE]: '' }}
      >
        <legend className="mb-1 text-sm font-medium">
          {t('activities.absenceNotices.form.category')}
          <RequiredMark srLabel={t('foundation.forms.required')} />
        </legend>
        <div className="grid grid-cols-3 gap-2">
          {ABSENCE_CATEGORIES.map((category) => (
            <label
              key={category}
              className={`flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-md border px-2 text-center text-sm font-medium focus-within:ring-2 ${
                state.category === category ? 'border-primary bg-accent' : ''
              }`}
            >
              <input
                type="radio"
                name="absence-notice-category"
                className="sr-only"
                value={category}
                checked={state.category === category}
                onChange={() => {
                  update({ category })
                }}
                data-testid={`absence-notice-category-${category}`}
              />
              <span>{t(`activities.absenceNotices.category.${category}`)}</span>
            </label>
          ))}
        </div>
        <FieldErrorMessage
          fieldId={FIELD.category}
          message={problems.find((p) => p.fieldId === FIELD.category)?.message ?? null}
        />
      </fieldset>

      <div className="flex flex-col gap-2">
        <Label htmlFor={FIELD.note}>
          {t('activities.absenceNotices.form.note', {
            count: String(state.note.length),
            max: String(ABSENCE_NOTE_MAX),
          })}
        </Label>
        <Textarea
          id={FIELD.note}
          rows={3}
          value={state.note}
          disabled={!editable}
          onChange={(event) => {
            update({ note: event.target.value })
          }}
          {...fieldProblemProps(problems, FIELD.note, noteHintId)}
        />
        <p id={noteHintId} className="text-muted-foreground text-xs" data-testid="absence-notice-note-warning">
          {t('activities.absenceNotices.form.noteWarning')}
        </p>
        <FieldErrorMessage
          fieldId={FIELD.note}
          message={problems.find((p) => p.fieldId === FIELD.note)?.message ?? null}
        />
      </div>

      {editable ? <PreviewLine state={state} /> : null}

      {editable ? (
        <div className="flex flex-col gap-3">
          <Button type="submit" className="min-h-11" disabled={pending} data-testid="absence-notice-submit">
            {notice ? t('activities.absenceNotices.form.save') : t('activities.absenceNotices.form.submit')}
          </Button>
          {notice ? (
            <>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                disabled={pending || notStarted}
                aria-describedby={notStarted ? endHintId : undefined}
                onClick={() => void close('end')}
                data-testid="absence-notice-end"
              >
                {t('activities.absenceNotices.form.end', { name: personName })}
              </Button>
              {notStarted ? (
                // Ending sets the last day to yesterday, so a notice that starts today or later cannot end (#1438).
                <p id={endHintId} className="text-muted-foreground text-xs" data-testid="absence-notice-end-hint">
                  {t('activities.absenceNotices.form.endNotYet')}
                </p>
              ) : null}
              <div className="flex flex-col gap-2 border-t pt-3">
                <Label htmlFor={reasonId}>{t('activities.absenceNotices.form.withdrawReason')}</Label>
                <Input
                  id={reasonId}
                  className="min-h-11"
                  value={reason}
                  maxLength={ABSENCE_NOTE_MAX}
                  onChange={(event) => {
                    setReason(event.target.value)
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  disabled={pending}
                  onClick={() => void close('withdraw')}
                  data-testid="absence-notice-withdraw"
                >
                  {t('activities.absenceNotices.form.withdraw')}
                </Button>
              </div>
            </>
          ) : null}
        </div>
      ) : (
        <p className="text-muted-foreground text-sm" data-testid="absence-notice-closed">
          {notice.endsOn
            ? t('activities.absenceNotices.closedUntil', { date: shortDate(notice.endsOn, locale) })
            : t('activities.absenceNotices.closed')}
        </p>
      )}
      <Link href={returnTo} className="text-primary inline-flex min-h-11 items-center underline">
        {t('activities.absenceNotices.form.back')}
      </Link>
    </form>
  )
}

function EditLoader({ id, profile, returnTo }: { id: string; profile: ClubProfile; returnTo: string }) {
  const t = useT()
  const query = useAbsenceNotice(id)
  if (!query.data && query.isFetching) return <MemberSkeleton shape="fields" label={t('activities.club.loading')} />
  if (!query.data) {
    return (
      <ErrorMessage
        label={t('activities.absenceNotices.errors.load')}
        action={
          <Button type="button" variant="outline" className="min-h-11" onClick={() => void query.refetch()}>
            {t('activities.club.actions.retry')}
          </Button>
        }
      />
    )
  }
  return <AbsenceNoticeForm key={query.data.updatedAt} profile={profile} notice={query.data} returnTo={returnTo} />
}

export function AbsenceNoticeFormPage({ id }: { id?: string }) {
  const search = useSearchParams()
  return (
    <ActivitiesClubFrame skeleton="fields">
      {(profile) => {
        const fallback = '/club/profile'
        const returnTo = safeReturnTo(search.get('returnTo'), fallback)
        return id ? (
          <EditLoader id={id} profile={profile} returnTo={returnTo} />
        ) : (
          <AbsenceNoticeForm profile={profile} notice={null} returnTo={returnTo} />
        )
      }}
    </ActivitiesClubFrame>
  )
}
