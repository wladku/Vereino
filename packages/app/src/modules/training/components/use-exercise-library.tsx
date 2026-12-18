'use client'
// The exercise library in an outline editor (exercise library spec *UI*, J-EX01, J-EX02; #1690), shared by the phone
// editor and the panel editor: "Add from library" opens the sheet for one part and loads the chosen exercise into the
// saved outline (its version in the request; a 409 shows the shared conflict bar), "Save to my exercises" opens the
// save dialog for one saved exercise. Both need the outline saved without pending changes: a load changes the
// outline's version, and the save names an exercise by its saved position.
import * as React from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { surfaceRecordConflict } from '@open-mercato/ui/backend/conflicts'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import type { useT } from '@open-mercato/shared/lib/i18n/context'
import { OUTLINE_LIMITS, type OutlineExercise, type OutlinePart, type OutlineParts } from '../lib/outline'
import { ExerciseLibrarySheet } from './ExerciseLibrarySheet'
import { SaveExerciseDialog } from './SaveExerciseDialog'
import { LIBRARY_EXERCISES_QUERY_KEY, errorCodeOf, loadExercise } from './exercise-client'

type Translate = ReturnType<typeof useT>

export type LibraryOutline = {
  id: string
  updatedAt: string
  ageCategory: string
  sectionId: string | null
  parts: OutlineParts
}

export function useExerciseLibrary({
  outline,
  dirty,
  t,
  onLoaded,
}: {
  /** The saved outline, or null for a new one (nothing can be loaded into it yet). */
  outline: LibraryOutline | null
  /** The form holds unsaved changes. */
  dirty: boolean
  t: Translate
  /** After a load: refresh the outline (the editor starts again from the saved state). */
  onLoaded: () => Promise<void>
}) {
  const [sheetPart, setSheetPart] = React.useState<OutlinePart | null>(null)
  const [saving, setSaving] = React.useState<{ part: OutlinePart; index: number; exercise: OutlineExercise } | null>(
    null,
  )
  const [busy, setBusy] = React.useState(false)
  const queryClient = useQueryClient()
  const reasonFor = (part: OutlinePart): string | null => {
    if (dirty) return t('training.exercises.sheet.saveFirst')
    if (outline && outline.parts[part].length >= OUTLINE_LIMITS.exercisesPerPart) {
      return t('training.exercises.sheet.partFull')
    }
    return null
  }
  /** "Save to my exercises" is offered for an exercise of the saved outline only. */
  const canSave = (part: OutlinePart, index: number) =>
    Boolean(outline) && !dirty && index < (outline?.parts[part].length ?? 0)
  const elements = (
    <>
      {outline && sheetPart ? (
        <ExerciseLibrarySheet
          open
          onOpenChange={(open) => {
            if (!open) setSheetPart(null)
          }}
          part={sheetPart}
          disabledReason={reasonFor(sheetPart)}
          busy={busy}
          t={t}
          onAdd={(source, name) => {
            const part = sheetPart
            setBusy(true)
            void loadExercise(
              outline.id,
              { part, source, outlineUpdatedAt: outline.updatedAt },
              t('training.exercises.errors.load'),
            )
              .then(async (loaded) => {
                setSheetPart(null)
                await onLoaded()
                flash(
                  t(loaded.imageSkipped ? 'training.exercises.loadedNoImage' : 'training.exercises.loaded', {
                    name,
                  }),
                  'success',
                )
              })
              .catch((error: unknown) => {
                if (errorCodeOf(error) === 'exercise_changed') {
                  // The outline was re-published with that exercise changed: the list is read again (J-EX02).
                  flash(t('training.errors.exercise_changed'), 'error')
                  void queryClient.invalidateQueries({ queryKey: [LIBRARY_EXERCISES_QUERY_KEY] })
                  return
                }
                if (!surfaceRecordConflict(error, t)) {
                  flash(
                    error instanceof Error && error.message ? error.message : t('training.exercises.errors.load'),
                    'error',
                  )
                }
              })
              .finally(() => {
                setBusy(false)
              })
          }}
        />
      ) : null}
      {outline && saving ? (
        <SaveExerciseDialog
          open
          onOpenChange={(open) => {
            if (!open) setSaving(null)
          }}
          outlineId={outline.id}
          outlineAgeCategory={outline.ageCategory}
          sectionId={outline.sectionId}
          part={saving.part}
          index={saving.index}
          exercise={saving.exercise}
          t={t}
        />
      ) : null}
    </>
  )
  return {
    openSheet: (part: OutlinePart) => {
      setSheetPart(part)
    },
    openSave: (part: OutlinePart, index: number, exercise: OutlineExercise) => {
      setSaving({ part, index, exercise })
    },
    canSave,
    enabled: Boolean(outline),
    elements,
  }
}
