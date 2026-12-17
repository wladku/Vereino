'use client'
// "Save to my exercises" (exercise library spec *UI*, J-EX01; REQ-EX01; #1690): a dialog opened from one saved exercise
// of an outline, in the phone and the panel editor. The fields are prefilled from the exercise, the part tag from the
// part it sits in and the age category from the outline's; "for the club" saves it as a club exercise (every coach may,
// Q-EX05). The image is copied by the server. A 422 shows at its field; the dialog keeps its content after a failure.
import * as React from 'react'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { Button } from '@open-mercato/ui/primitives/button'
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@open-mercato/ui/primitives/dialog'
import type { useT } from '@open-mercato/shared/lib/i18n/context'
import { focusFirstProblem, withServerProblem, type FieldProblem } from '@vereino/ui'
import { DialogContent } from '@/components/ui/dialog'
import type { OutlineExercise, OutlinePart } from '../lib/outline'
import {
  ExerciseFields,
  exerciseFieldIds,
  exerciseFormOf,
  exerciseInputOf,
  exerciseProblems,
  type ExerciseFormState,
} from './ExerciseFields'
import { createExercise, useAgeCategoryOptions } from './exercise-client'

type Translate = ReturnType<typeof useT>

/** The field a refused save named (a coded 422 with `field`; #1331), as the form's field id. */
export function serverProblem(error: unknown, idBase: string, fallback: string): FieldProblem | null {
  const thrown = error as { field?: unknown; message?: unknown; body?: { field?: unknown } } | null
  const named = thrown?.field ?? thrown?.body?.field
  if (typeof named !== 'string') return null
  const ids = exerciseFieldIds(idBase) as Record<string, string>
  const fieldId = ids[named] ?? (named.startsWith('players') ? ids.players : `${idBase}-${named}`)
  return { fieldId, message: typeof thrown?.message === 'string' && thrown.message ? thrown.message : fallback }
}

export function SaveExerciseDialog({
  open,
  onOpenChange,
  outlineId,
  outlineAgeCategory,
  sectionId,
  part,
  index,
  exercise,
  t,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  outlineId: string
  outlineAgeCategory: string
  sectionId: string | null
  part: OutlinePart
  index: number
  exercise: OutlineExercise
  t: Translate
}) {
  const idBase = React.useId()
  const ages = useAgeCategoryOptions(sectionId)
  const [draft, setForm] = React.useState<ExerciseFormState>(() => exerciseFormOf({ ...exercise, parts: [part] }))
  const [attempted, setAttempted] = React.useState(false)
  const [server, setServer] = React.useState<FieldProblem | null>(null)
  const [busy, setBusy] = React.useState(false)
  // Until the coach picks age categories, the outline's own (a label) is preselected once the club's list is known.
  const [agesTouched, setAgesTouched] = React.useState(false)
  const outlineAge = ages.data?.items.find(
    (option) => option.label === outlineAgeCategory || option.value === outlineAgeCategory,
  )
  const withAges: ExerciseFormState =
    agesTouched || !outlineAge ? draft : { ...draft, ageCategories: [outlineAge.value] }
  // An outline of a section saves in its section's discipline: its tag lists are offered.
  const sectionDiscipline = sectionId ? (ages.data?.discipline ?? null) : null
  const form: ExerciseFormState = sectionDiscipline ? { ...withAges, discipline: sectionDiscipline } : withAges
  const own = exerciseProblems(form, idBase, t)
  const problems = withServerProblem(own, server, [])
  const save = async () => {
    setAttempted(true)
    setServer(null)
    if (own.length > 0) {
      focusFirstProblem(own)
      return
    }
    setBusy(true)
    try {
      await createExercise(
        { ...exerciseInputOf(form), fromOutline: { outlineId, part, index } },
        t('training.exercises.errors.save'),
      )
      flash(t('training.exercises.saved'), 'success')
      onOpenChange(false)
    } catch (error: unknown) {
      const problem = serverProblem(error, idBase, t('training.exercises.errors.save'))
      if (problem) setServer(problem)
      else flash(error instanceof Error && error.message ? error.message : t('training.exercises.errors.save'), 'error')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-dvh w-full max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('training.exercises.save.title')}</DialogTitle>
          <DialogDescription>{t('training.exercises.save.help')}</DialogDescription>
        </DialogHeader>
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault()
            // The dialog renders inside an editor's form (a portal): its submit must not reach that form.
            event.stopPropagation()
            void save()
          }}
          data-testid="training-save-exercise-form"
        >
          <ExerciseFields
            idBase={idBase}
            form={form}
            onChange={(next) => {
              setForm(next)
              setAgesTouched(true)
              setServer(null)
            }}
            problems={problems}
            attempted={attempted}
            ageOptions={ages.data?.items ?? []}
            disciplineEditable={!sectionId}
            clubSwitch="on"
            t={t}
          />
          <DialogFooter className="mt-4">
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => {
                onOpenChange(false)
              }}
            >
              {t('training.editor.cancel')}
            </Button>
            <Button type="submit" className="min-h-11" disabled={busy} data-testid="training-save-exercise-submit">
              {t('training.exercises.save.submit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
