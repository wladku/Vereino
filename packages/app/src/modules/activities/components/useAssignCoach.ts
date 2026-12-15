'use client'
// The coach picker's state and save (README B-15, flow F-03 path A; E06-S13 #95), shared by the panel's
// `AssignCoachDialog` and the phone's `AssignCoachSheet` (E10-S08 #273, REQ-A10): the coaches of the club for a planned
// session (without the current one), the free ones first, narrowed by a search; a coach with an overlapping session
// is disabled with "Busy: {session}". The save sends the session's lock token; a stale token surfaces the conflict, a
// coach who became busy meanwhile (409 `occurrence_coach_conflict`) reloads the list with the message, and a session
// that was cancelled or closed meanwhile closes the picker and refreshes the caller. Coach substitutions spec phase 2
// (#1582, REQ-CS06): the `correct` mode corrects a closed session's coach — the options of
// `GET /coach-correction` (busy counts the done sessions too), a required reason of 3–200 characters, the problems
// listed and marked at their fields, and a session whose month closed meanwhile closes the picker and refreshes.
import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { surfaceRecordConflict } from '@open-mercato/ui/backend/conflicts'
import {
  apiCallOrThrow,
  readApiResultOrThrow,
  withScopedApiRequestHeaders,
} from '@open-mercato/ui/backend/utils/apiCall'
import { buildOptimisticLockHeader } from '@open-mercato/ui/backend/utils/optimisticLock'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { errorCodeOf } from '@vereino/core'
import { focusFirstProblem, type FieldProblem } from '@vereino/ui'
import { CORRECTION_REASON_MIN, pickerOptions, type SubstituteOption } from '../lib/substitutions'
import { OWN_FORBIDDEN_STATE, errorMessage } from './client-helpers'

export type StaffableOccurrence = {
  id: string
  activityName?: string | null
  startAt: string | null
  coachPersonId: string | null
  updatedAt: string | null
}

type SubstituteOptions = { currentCoachPersonId: string | null; items: SubstituteOption[] }

/** `assign` staffs a planned session; `correct` records who really led a closed one (#1582). */
export type CoachPickerMode = 'assign' | 'correct'

/** A refusal after which the picker closes and the caller shows the session's new state. */
const STALE_SESSION_CODES = new Set(['occurrence_not_planned', 'correction_not_done', 'correction_window_closed'])

export function useAssignCoach({
  occurrence,
  open,
  onOpenChange,
  onDone,
  mode = 'assign',
}: {
  occurrence: StaffableOccurrence
  open: boolean
  onOpenChange: (open: boolean) => void
  onDone: () => Promise<void>
  mode?: CoachPickerMode
}) {
  const t = useT()
  const correcting = mode === 'correct'
  const path = `/api/activities/occurrences/${encodeURIComponent(occurrence.id)}/${correcting ? 'coach-correction' : 'coach'}`
  const failed = t(correcting ? 'activities.substitutions.errors.correct' : 'activities.substitutions.errors.assign')
  const ids = React.useId()
  const fieldIds = React.useMemo(() => ({ coach: `${ids}-coach`, reason: `${ids}-reason` }), [ids])
  const [attempted, setAttempted] = React.useState(false)
  const [coachId, setCoachId] = React.useState('')
  const [reason, setReason] = React.useState('')
  const [search, setSearch] = React.useState('')
  const [pending, setPending] = React.useState(false)
  const [problem, setProblem] = React.useState<string | null>(null)
  const options = useQuery({
    queryKey: ['activities-occurrence-coach-options', occurrence.id, mode],
    queryFn: () => readApiResultOrThrow<SubstituteOptions>(path, OWN_FORBIDDEN_STATE),
    enabled: open,
    retry: false,
  })
  const all = React.useMemo(() => options.data?.items ?? [], [options.data])
  const items = React.useMemo(() => pickerOptions(all, search), [all, search])

  /** The correction's own problems (#1582): a coach and a reason are required; each clears once filled. */
  const ownProblems = (): FieldProblem[] => {
    if (!correcting) return []
    const found: FieldProblem[] = []
    if (!coachId) found.push({ fieldId: fieldIds.coach, message: t('activities.substitutions.chooseCoach') })
    if (reason.trim().length < CORRECTION_REASON_MIN) {
      found.push({ fieldId: fieldIds.reason, message: t('activities.substitutions.correct.reasonRequired') })
    }
    return found
  }
  const problems = attempted ? ownProblems() : []

  const close = (next: boolean) => {
    // A picker opened again starts empty, without the previous attempt's choice or message.
    if (!next) {
      setCoachId('')
      setReason('')
      setSearch('')
      setProblem(null)
      setAttempted(false)
    }
    onOpenChange(next)
  }

  const choose = (next: string) => {
    setCoachId(next)
    setProblem(null)
  }

  const submit = async () => {
    const missing = ownProblems()
    if (missing.length > 0) {
      setAttempted(true)
      setProblem(null)
      focusFirstProblem(missing)
      return
    }
    if (!coachId) {
      setProblem(t('activities.substitutions.chooseCoach'))
      return
    }
    setPending(true)
    setProblem(null)
    try {
      await withScopedApiRequestHeaders(buildOptimisticLockHeader(occurrence.updatedAt), () =>
        apiCallOrThrow(
          path,
          {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              coachPersonId: coachId,
              reason: correcting ? reason.trim() : reason.trim() || null,
            }),
          },
          { errorMessage: failed },
        ),
      )
      const name = all.find((item) => item.id === coachId)?.name ?? ''
      flash(
        t(correcting ? 'activities.substitutions.correct.done' : 'activities.substitutions.assigned', { name }),
        'success',
      )
      close(false)
      await onDone()
    } catch (error: unknown) {
      const code = errorCodeOf(error)
      if (surfaceRecordConflict(error, t, { onRefresh: () => void onDone() })) {
        close(false)
      } else if (code && STALE_SESSION_CODES.has(code)) {
        flash(errorMessage(error, failed), 'error')
        close(false)
        await onDone()
      } else {
        // A coach who became busy meanwhile: the list shows it disabled now.
        if (code === 'occurrence_coach_conflict') {
          setCoachId('')
          void options.refetch()
        }
        setProblem(errorMessage(error, failed))
      }
    } finally {
      setPending(false)
    }
  }

  return {
    mode,
    fieldIds,
    problems,
    options,
    items,
    coachId,
    choose,
    reason,
    setReason,
    search,
    setSearch,
    pending,
    problem,
    close,
    submit,
  }
}
