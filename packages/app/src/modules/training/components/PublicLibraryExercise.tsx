'use client'
// `/library/e/[exerciseId]` — an exercise shared with the public (exercise library spec phase 3, REQ-EX05, REQ-EX06;
// #1690): the read view with the credit and the licence notice, and "Report" (rate-limited); no rating. Without a
// session. States: loading (when the server could not read it), not found, error with retry.
import type * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { Button } from '@open-mercato/ui/primitives/button'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { VocabularyScope } from '@vereino/ui'
import type { LibraryExercise } from './exercise-client'
import { LibraryExerciseView } from './LibraryExerciseView'
import type { PublicExerciseLoad } from './public-library-exercise-server'
import { ReportForm } from './ReportForm'

export function PublicLibraryExercise({ exerciseId, initial }: { exerciseId: string; initial?: PublicExerciseLoad }) {
  const t = useT()
  const query = useQuery({
    queryKey: ['training-public-library-exercise', exerciseId],
    initialData: initial,
    queryFn: async (): Promise<PublicExerciseLoad> => {
      const call = await apiCall<LibraryExercise>(
        `/api/training/public/library/exercises/${encodeURIComponent(exerciseId)}`,
      )
      if (call.status === 404) return { status: 'not_found' }
      if (!call.ok || !call.result) throw new Error(String(call.status))
      return { status: 'ok', exercise: call.result }
    },
  })
  let body: React.ReactNode
  if (!query.data && query.isFetching) {
    body = <p className="text-muted-foreground">{t('training.public.exerciseLoading')}</p>
  } else if (!query.data) {
    body = (
      <div className="flex flex-col gap-3">
        <p>{t('training.public.exerciseError')}</p>
        <div>
          <Button type="button" variant="outline" className="min-h-11" onClick={() => void query.refetch()}>
            {t('training.club.actions.retry')}
          </Button>
        </div>
      </div>
    )
  } else if (query.data.status === 'not_found') {
    body = (
      <p className="text-muted-foreground" data-testid="training-public-missing">
        {t('training.public.exerciseNotFound')}
      </p>
    )
  } else {
    const exercise = query.data.exercise
    body = (
      <>
        <h1 className="text-2xl font-semibold" data-testid="training-public-title">
          {exercise.name}
        </h1>
        {/* Sessionless: the club's words need a session (the vocabulary route answers 401), so the base texts. */}
        <VocabularyScope vocabulary={null}>
          <LibraryExerciseView exercise={exercise} />
        </VocabularyScope>
        <ReportForm entryId={exercise.ref} subject="exercise" isPublic />
      </>
    )
  }
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-4 py-6" data-testid="training-public-exercise">
      <p className="text-muted-foreground text-sm">{t('training.public.exerciseKicker')}</p>
      {body}
    </main>
  )
}
