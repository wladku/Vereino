'use client'
// The results card of a competition session (any-discipline spec *UI* → `/club/occurrences/[id]` — Results card,
// REQ-AD08; #1503), in the coach block once the session started: one row per person on the attendance list with a
// place and a result (for example a time), people marked absent greyed and skipped. "Save" replaces the session's
// results (an emptied row clears its result), "Clear" removes them all; both save against the session version, and a
// save by someone else meanwhile shows the shared conflict bar and refreshes. Recording is optional; nothing is ranked.
import * as React from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { surfaceRecordConflict } from '@open-mercato/ui/backend/conflicts'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { Button } from '@open-mercato/ui/primitives/button'
import { Input } from '@open-mercato/ui/primitives/input'
import { Label } from '@open-mercato/ui/primitives/label'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import {
  ErrorSummary,
  FieldErrorMessage,
  MemberSkeleton,
  Notice,
  fieldProblemProps,
  focusFirstProblem,
  problemOf,
  type FieldProblem,
  useVocabularyT,
} from '@vereino/ui'
import {
  RESULT_VALUE_MAX,
  resultCardPeople,
  resultDraftsToItems,
  type ResultDraft,
  type ResultDraftProblem,
} from '../../lib/competition-results'
import { ATTENDANCE_LIST_QUERY_KEY, errorText, useAttendanceList } from './club-client'
import { RESULTS_QUERY_KEY, saveCompetitionResults, useCompetitionResults } from './results-client'

function fieldId(base: string, personId: string, field: 'place' | 'value'): string {
  return `${base}-${field}-${personId}`
}

export function CompetitionResultsCard({
  occurrenceId,
  onSaved,
}: {
  occurrenceId: string
  /** Called after a save (with the message the page flashes and reads out) or a conflict (empty), to read the session again. */
  onSaved: (message: string) => Promise<void>
}) {
  const t = useVocabularyT(useT())
  const base = React.useId().replaceAll(':', '')
  const queryClient = useQueryClient()
  const resultsQuery = useCompetitionResults(occurrenceId)
  const listQuery = useAttendanceList(occurrenceId)
  // The coach's edits over the stored results; the card remounts with the session version after a save.
  const [edits, setEdits] = React.useState<Record<string, ResultDraft>>({})
  const [problems, setProblems] = React.useState<FieldProblem[]>([])
  const [pending, setPending] = React.useState(false)

  const results = resultsQuery.data ?? null
  const list = listQuery.data?.status === 'ok' ? listQuery.data.list : null
  const people = React.useMemo(
    () =>
      resultCardPeople(
        (list?.rows ?? []).map((row) => ({
          personId: row.personId,
          name: [row.firstName, row.lastName].filter(Boolean).join(' '),
          actual: row.actual,
        })),
        results?.items ?? [],
      ),
    [list, results],
  )
  // The drafts: the stored results, overridden by what the coach typed.
  const drafts = React.useMemo<Record<string, ResultDraft>>(
    () =>
      Object.fromEntries(
        people.map((person) => [
          person.personId,
          edits[person.personId] ?? {
            personId: person.personId,
            place: person.place === null ? '' : String(person.place),
            value: person.value ?? '',
          },
        ]),
      ),
    [people, edits],
  )

  if (resultsQuery.isLoading || listQuery.isLoading) {
    return <MemberSkeleton shape="rows" label={t('activities.results.loading')} />
  }
  if (resultsQuery.isError || !results) {
    return (
      <Notice data-testid="results-error">
        <p className="max-w-prose">{t('activities.results.errors.load')}</p>
      </Notice>
    )
  }

  const problemText = (problem: ResultDraftProblem['problem']) =>
    problem === 'place_invalid'
      ? t('activities.results.problems.place')
      : t('activities.results.problems.value', { max: RESULT_VALUE_MAX })
  const toFieldProblems = (found: ResultDraftProblem[]): FieldProblem[] =>
    found.map((entry) => {
      const name = people.find((person) => person.personId === entry.personId)?.name ?? ''
      return {
        fieldId: fieldId(base, entry.personId, entry.field),
        message: `${name}: ${problemText(entry.problem)}`,
      }
    })

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: [RESULTS_QUERY_KEY, occurrenceId] })
    await queryClient.invalidateQueries({ queryKey: [ATTENDANCE_LIST_QUERY_KEY, occurrenceId] })
  }

  const submit = async (clear: boolean) => {
    const editable = people.filter((person) => person.editable)
    const { items, problems: found } = resultDraftsToItems(
      clear
        ? []
        : editable.map((person) => drafts[person.personId] ?? { personId: person.personId, place: '', value: '' }),
    )
    if (found.length > 0) {
      const next = toFieldProblems(found)
      setProblems(next)
      focusFirstProblem(next)
      return
    }
    setProblems([])
    setPending(true)
    try {
      await saveCompetitionResults(
        occurrenceId,
        items,
        t('activities.results.errors.save'),
        results.occurrenceUpdatedAt,
      )
      await refresh()
      // The page flashes the message and reads it out (its live region).
      await onSaved(clear ? t('activities.results.cleared') : t('activities.results.saved'))
    } catch (error: unknown) {
      if (
        surfaceRecordConflict(error, t, {
          onRefresh: () => {
            void refresh()
            void onSaved('')
          },
        })
      )
        return
      flash(errorText(error, t('activities.results.errors.save')), 'error')
    } finally {
      setPending(false)
    }
  }

  const update = (personId: string, field: 'place' | 'value', value: string) => {
    setEdits((current) => ({
      ...current,
      // `drafts` already holds the stored result overridden by earlier edits.
      [personId]: { ...drafts[personId], personId, [field]: value },
    }))
    // A mark clears as soon as the field changes.
    setProblems((current) => current.filter((problem) => problem.fieldId !== fieldId(base, personId, field)))
  }

  const anyEditable = people.some((person) => person.editable)
  const anyStored = results.items.length > 0

  return (
    <form
      className="flex flex-col gap-3"
      data-testid="results-form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        void submit(false)
      }}
    >
      <p className="text-muted-foreground text-sm">{t('activities.results.hint')}</p>
      <ErrorSummary title={t('foundation.forms.problemsTitle')} problems={problems} data-testid="results-problems" />
      {!anyEditable ? (
        <Notice data-testid="results-empty">
          <p className="max-w-prose">{t('activities.results.empty')}</p>
        </Notice>
      ) : null}
      <ul className="flex flex-col gap-3">
        {people.map((person) => {
          const draft = drafts[person.personId] ?? { personId: person.personId, place: '', value: '' }
          const placeId = fieldId(base, person.personId, 'place')
          const valueId = fieldId(base, person.personId, 'value')
          if (!person.editable) {
            return (
              <li
                key={person.personId}
                className="text-muted-foreground text-sm"
                data-testid="results-row-absent"
                data-person-id={person.personId}
              >
                {t('activities.results.absent', { name: person.name })}
              </li>
            )
          }
          return (
            <li
              key={person.personId}
              className="flex flex-col gap-2 sm:flex-row sm:items-start sm:gap-3"
              data-testid="results-row"
              data-person-id={person.personId}
            >
              <span className="min-w-0 font-medium sm:w-40 sm:pt-2">{person.name}</span>
              <div className="flex flex-col gap-1 sm:w-28">
                <Label htmlFor={placeId}>{t('activities.results.place')}</Label>
                <Input
                  id={placeId}
                  inputMode="numeric"
                  maxLength={3}
                  className="min-h-11"
                  value={draft.place}
                  disabled={pending}
                  aria-label={t('activities.results.placeFor', { name: person.name })}
                  data-testid="results-place"
                  {...fieldProblemProps(problems, placeId)}
                  onChange={(event) => {
                    update(person.personId, 'place', event.target.value)
                  }}
                />
                <FieldErrorMessage fieldId={placeId} message={problemOf(problems, placeId)} />
              </div>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <Label htmlFor={valueId}>{t('activities.results.value')}</Label>
                <Input
                  id={valueId}
                  className="min-h-11"
                  value={draft.value}
                  disabled={pending}
                  aria-label={t('activities.results.valueFor', { name: person.name })}
                  data-testid="results-value"
                  {...fieldProblemProps(problems, valueId)}
                  onChange={(event) => {
                    update(person.personId, 'value', event.target.value)
                  }}
                />
                <FieldErrorMessage fieldId={valueId} message={problemOf(problems, valueId)} />
              </div>
            </li>
          )
        })}
      </ul>
      <div className="flex flex-wrap justify-end gap-2">
        {anyStored ? (
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={pending}
            data-testid="results-clear"
            onClick={() => {
              void submit(true)
            }}
          >
            {t('activities.results.clear')}
          </Button>
        ) : null}
        {anyEditable ? (
          <Button type="submit" className="min-h-11" disabled={pending} data-testid="results-save">
            {t('activities.results.save')}
          </Button>
        ) : null}
      </div>
    </form>
  )
}
