'use client'
// The fields of an own or club exercise (exercise library spec *UI*, J-EX01, DD-EX07; REQ-EX01, REQ-EX09; #1690): name,
// minutes, organisation, coaching points, then the tags — the parts it fits (at least one), the age categories (the
// club's categories), the topics and the equipment (the discipline's fixed lists) and a number of players — and the
// "for the club" switch. Used by the save dialog of both editors and the exercise page. Required fields carry
// `RequiredMark` and `aria-required`; a failed save lists the problems in `ErrorSummary` and marks each field (#1331).
import * as React from 'react'
import { Input } from '@open-mercato/ui/primitives/input'
import { Label } from '@open-mercato/ui/primitives/label'
import { Textarea } from '@open-mercato/ui/primitives/textarea'
import type { useT } from '@open-mercato/shared/lib/i18n/context'
import { DISCIPLINE_IDS, EXERCISE_TAG_PARTS, exerciseTagCatalogue } from '@vereino/core'
import {
  ErrorSummary,
  FIELD_GROUP_ATTRIBUTE,
  FieldErrorMessage,
  RequiredMark,
  RequiredNote,
  fieldProblemProps,
  problemOf,
  type FieldProblem,
} from '@vereino/ui'
import { OUTLINE_LIMITS, type OutlinePart } from '../lib/outline'
import type { ExerciseInput } from './exercise-client'

type Translate = ReturnType<typeof useT>

export type ExerciseFormState = {
  name: string
  minutes: string
  organisation: string
  coachingPoints: string
  parts: OutlinePart[]
  ageCategories: string[]
  topics: string[]
  equipment: string[]
  playersMin: string
  playersMax: string
  forClub: boolean
  discipline: string
}

export function exerciseFormOf(source: {
  name: string
  minutes: number
  organisation: string
  coachingPoints: string
  parts?: OutlinePart[]
  ageCategories?: string[]
  topics?: string[]
  equipment?: string[]
  playersMin?: number | null
  playersMax?: number | null
  visibility?: string
  discipline?: string
}): ExerciseFormState {
  return {
    name: source.name,
    minutes: String(source.minutes || ''),
    organisation: source.organisation,
    coachingPoints: source.coachingPoints,
    parts: source.parts ?? [],
    ageCategories: source.ageCategories ?? [],
    topics: source.topics ?? [],
    equipment: source.equipment ?? [],
    playersMin: source.playersMin ? String(source.playersMin) : '',
    playersMax: source.playersMax ? String(source.playersMax) : '',
    forClub: source.visibility === 'club',
    discipline: source.discipline ?? 'football',
  }
}

const int = (value: string) => {
  const parsed = Number.parseInt(value, 10)
  return Number.isFinite(parsed) ? parsed : null
}

export function exerciseInputOf(form: ExerciseFormState): ExerciseInput {
  return {
    name: form.name.trim(),
    minutes: int(form.minutes) ?? 0,
    organisation: form.organisation.trim(),
    coachingPoints: form.coachingPoints.trim(),
    parts: form.parts,
    ageCategories: form.ageCategories,
    topics: form.topics,
    equipment: form.equipment,
    playersMin: int(form.playersMin),
    playersMax: int(form.playersMax),
    visibility: form.forClub ? 'club' : 'own',
    discipline: form.discipline,
  }
}

/** The field ids of the form, in the order the summary lists them. */
export function exerciseFieldIds(idBase: string) {
  return {
    name: `${idBase}-name`,
    minutes: `${idBase}-minutes`,
    parts: `${idBase}-parts`,
    players: `${idBase}-players-min`,
  }
}

/** The client-side checks the server repeats. */
export function exerciseProblems(form: ExerciseFormState, idBase: string, t: Translate): FieldProblem[] {
  const ids = exerciseFieldIds(idBase)
  const problems: FieldProblem[] = []
  if (!form.name.trim()) problems.push({ fieldId: ids.name, message: t('training.exercises.problems.name') })
  const minutes = int(form.minutes)
  if (minutes === null || minutes < 1 || minutes > OUTLINE_LIMITS.exerciseMinutes.max) {
    problems.push({ fieldId: ids.minutes, message: t('training.exercises.problems.minutes') })
  }
  if (form.parts.length === 0) problems.push({ fieldId: ids.parts, message: t('training.exercises.problems.parts') })
  const min = int(form.playersMin)
  const max = int(form.playersMax)
  const bothEmpty = !form.playersMin.trim() && !form.playersMax.trim()
  if (!bothEmpty && (min === null || max === null || min < 1 || max > 200 || min > max)) {
    problems.push({ fieldId: ids.players, message: t('training.exercises.problems.players') })
  }
  return problems
}

function toggle(values: readonly string[], value: string, on: boolean): string[] {
  return on ? [...new Set([...values, value])] : values.filter((item) => item !== value)
}

function ChipGroup({
  id,
  legend,
  options,
  values,
  onChange,
  required,
  problems,
  t,
  testId,
}: {
  id: string
  legend: string
  options: { value: string; label: string }[]
  values: readonly string[]
  onChange: (values: string[]) => void
  required?: boolean
  problems?: readonly FieldProblem[]
  t: Translate
  testId: string
}) {
  if (options.length === 0) return null
  return (
    <fieldset
      id={id}
      className="flex flex-col gap-2"
      {...{ [FIELD_GROUP_ATTRIBUTE]: '' }}
      // A fieldset takes no `aria-required` (axe `aria-allowed-attr`): the RequiredMark in its legend says it.
      {...(problems ? fieldProblemProps(problems, id) : {})}
      data-testid={testId}
    >
      <legend className="text-sm font-medium">
        {legend}
        {required ? <RequiredMark srLabel={t('foundation.forms.required')} /> : null}
      </legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => {
          const checked = values.includes(option.value)
          return (
            <label
              key={option.value}
              className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-3 text-sm ${
                checked ? 'border-primary bg-primary/10' : ''
              }`}
            >
              <input
                type="checkbox"
                className="h-4 w-4"
                checked={checked}
                onChange={(event) => {
                  onChange(toggle(values, option.value, event.target.checked))
                }}
                data-value={option.value}
              />
              {option.label}
            </label>
          )
        })}
      </div>
      {problems ? <FieldErrorMessage fieldId={id} message={problemOf(problems, id)} /> : null}
    </fieldset>
  )
}

export function ExerciseFields({
  idBase,
  form,
  onChange,
  problems,
  attempted,
  ageOptions,
  disciplineEditable,
  clubSwitch,
  t,
}: {
  idBase: string
  form: ExerciseFormState
  onChange: (form: ExerciseFormState) => void
  /** The problems to show (the form's own after a failed save, and the server's). */
  problems: readonly FieldProblem[]
  attempted: boolean
  ageOptions: { value: string; label: string }[]
  disciplineEditable: boolean
  /** Whether the "for the club" switch is offered (and may be turned off). */
  clubSwitch: 'on' | 'off' | 'locked'
  t: Translate
}) {
  const ids = exerciseFieldIds(idBase)
  const set = <K extends keyof ExerciseFormState>(key: K, value: ExerciseFormState[K]) => {
    onChange({ ...form, [key]: value })
  }
  const catalogue = exerciseTagCatalogue(form.discipline)
  const listed = (list: 'topics' | 'equipment') =>
    catalogue[list].map((value) => ({
      value,
      label: t(`training.exerciseTags.${form.discipline}.${list}.${value}`, value),
    }))
  // A value the club's list does not have (any more) stays shown, so it can be taken off.
  const ages = [
    ...ageOptions,
    ...form.ageCategories
      .filter((value) => !ageOptions.some((option) => option.value === value))
      .map((value) => ({ value, label: value })),
  ]
  const shown = attempted ? problems : []
  return (
    <div className="flex flex-col gap-4">
      <RequiredNote text={t('foundation.forms.requiredNote')} />
      {shown.length > 0 ? (
        <ErrorSummary
          title={t('training.exercises.problems.title')}
          problems={shown}
          data-testid="training-exercise-problems"
        />
      ) : null}
      <div className="flex flex-col gap-1">
        <Label htmlFor={ids.name}>
          {t('training.outline.fields.exerciseName')}
          <RequiredMark srLabel={t('foundation.forms.required')} />
        </Label>
        <Input
          id={ids.name}
          className="min-h-11"
          value={form.name}
          maxLength={OUTLINE_LIMITS.exerciseName}
          aria-required
          {...fieldProblemProps(shown, ids.name)}
          onChange={(event) => {
            set('name', event.target.value)
          }}
          data-testid="training-exercise-form-name"
        />
        <FieldErrorMessage fieldId={ids.name} message={problemOf(shown, ids.name)} />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={ids.minutes}>
          {t('training.outline.fields.minutes')}
          <RequiredMark srLabel={t('foundation.forms.required')} />
        </Label>
        <Input
          id={ids.minutes}
          type="number"
          inputMode="numeric"
          min={1}
          max={OUTLINE_LIMITS.exerciseMinutes.max}
          className="min-h-11"
          value={form.minutes}
          aria-required
          {...fieldProblemProps(shown, ids.minutes)}
          onChange={(event) => {
            set('minutes', event.target.value)
          }}
          data-testid="training-exercise-form-minutes"
        />
        <FieldErrorMessage fieldId={ids.minutes} message={problemOf(shown, ids.minutes)} />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${idBase}-organisation`}>{t('training.outline.fields.organisation')}</Label>
        <Textarea
          id={`${idBase}-organisation`}
          value={form.organisation}
          maxLength={OUTLINE_LIMITS.organisation}
          onChange={(event) => {
            set('organisation', event.target.value)
          }}
          data-testid="training-exercise-form-organisation"
        />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${idBase}-points`}>{t('training.outline.fields.coachingPoints')}</Label>
        <Textarea
          id={`${idBase}-points`}
          value={form.coachingPoints}
          maxLength={OUTLINE_LIMITS.coachingPoints}
          onChange={(event) => {
            set('coachingPoints', event.target.value)
          }}
          data-testid="training-exercise-form-points"
        />
      </div>
      <p className="text-muted-foreground text-xs">{t('training.exercises.noChildNames')}</p>
      {disciplineEditable ? (
        <div className="flex flex-col gap-1">
          <Label htmlFor={`${idBase}-discipline`}>{t('training.exercises.fields.discipline')}</Label>
          <select
            id={`${idBase}-discipline`}
            className="border-input bg-background min-h-11 rounded-md border px-3 text-base"
            value={form.discipline}
            onChange={(event) => {
              // The topic and equipment lists differ per discipline: the old choices do not carry over.
              onChange({ ...form, discipline: event.target.value, topics: [], equipment: [] })
            }}
            data-testid="training-exercise-form-discipline"
          >
            {DISCIPLINE_IDS.map((id) => (
              <option key={id} value={id}>
                {t(`training.exercises.disciplines.${id}`, id)}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      <ChipGroup
        id={ids.parts}
        legend={t('training.exercises.fields.parts')}
        options={EXERCISE_TAG_PARTS.map((part) => ({ value: part, label: t(`training.outline.parts.${part}`) }))}
        values={form.parts}
        onChange={(values) => {
          set('parts', values as OutlinePart[])
        }}
        required
        problems={shown}
        t={t}
        testId="training-exercise-form-parts"
      />
      <ChipGroup
        id={`${idBase}-ages`}
        legend={t('training.exercises.fields.ageCategories')}
        options={ages}
        values={form.ageCategories}
        onChange={(values) => {
          set('ageCategories', values)
        }}
        t={t}
        testId="training-exercise-form-ages"
      />
      <ChipGroup
        id={`${idBase}-topics`}
        legend={t('training.exercises.fields.topics')}
        options={listed('topics')}
        values={form.topics}
        onChange={(values) => {
          set('topics', values)
        }}
        t={t}
        testId="training-exercise-form-topics"
      />
      <ChipGroup
        id={`${idBase}-equipment`}
        legend={t('training.exercises.fields.equipment')}
        options={listed('equipment')}
        values={form.equipment}
        onChange={(values) => {
          set('equipment', values)
        }}
        t={t}
        testId="training-exercise-form-equipment"
      />
      <fieldset className="flex flex-col gap-1" {...{ [FIELD_GROUP_ATTRIBUTE]: '' }}>
        <legend className="text-sm font-medium">{t('training.exercises.fields.players')}</legend>
        <div className="flex items-center gap-2">
          <Input
            id={ids.players}
            type="number"
            inputMode="numeric"
            min={1}
            max={200}
            className="min-h-11 w-24"
            aria-label={t('training.exercises.fields.playersMin')}
            value={form.playersMin}
            {...fieldProblemProps(shown, ids.players)}
            onChange={(event) => {
              set('playersMin', event.target.value)
            }}
            data-testid="training-exercise-form-players-min"
          />
          <span aria-hidden="true">–</span>
          <Input
            id={`${idBase}-players-max`}
            type="number"
            inputMode="numeric"
            min={1}
            max={200}
            className="min-h-11 w-24"
            aria-label={t('training.exercises.fields.playersMax')}
            value={form.playersMax}
            onChange={(event) => {
              set('playersMax', event.target.value)
            }}
            data-testid="training-exercise-form-players-max"
          />
        </div>
        <FieldErrorMessage fieldId={ids.players} message={problemOf(shown, ids.players)} />
      </fieldset>
      {clubSwitch !== 'off' ? (
        <label className="inline-flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="h-4 w-4"
            checked={form.forClub}
            disabled={clubSwitch === 'locked'}
            onChange={(event) => {
              set('forClub', event.target.checked)
            }}
            data-testid="training-exercise-form-for-club"
          />
          {t('training.exercises.fields.forClub')}
        </label>
      ) : null}
    </div>
  )
}
