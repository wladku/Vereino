'use client'
// `/club/training/library/exercises/[ref]` — one library exercise (exercise library spec *UI*, J-EX03, J-EX05; REQ-EX03,
// REQ-EX06; phase 3, #1690): the read view with its credit, licence and tags; for a shared or starter exercise the 1–5
// rating (enabled once the coach closed a session whose outline holds a copy of it, BR-EX4) and "Report"; an exercise
// of an outline is rated and reported through its outline (DD-EX05), so the page links to it. Loading it into an
// outline happens from the outline editor's "Add from library". States: loading, error with retry, not found (hidden,
// removed, withdrawn or unknown), library off.
import * as React from 'react'
import Link from 'next/link'
import { useQueryClient } from '@tanstack/react-query'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { ErrorMessage } from '@open-mercato/ui/backend/detail'
import { Button } from '@open-mercato/ui/primitives/button'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { MemberSkeleton, Notice, ShareableAddress, shareableAddressLabels } from '@vereino/ui'
import {
  EXERCISES_HREF,
  LIBRARY_EXERCISE_QUERY_KEY,
  publicExerciseHref,
  rateLibraryExercise,
  useLibraryExercise,
} from '../exercise-client'
import { LibraryExerciseView } from '../LibraryExerciseView'
import { ReportForm } from '../ReportForm'
import { libraryEntryHref } from './library-client'
import { RatingStars } from './RatingStars'
import { TrainingClubFrame } from './TrainingClubFrame'

function ExerciseBody({ exerciseRef }: { exerciseRef: string }) {
  const t = useT()
  const client = useQueryClient()
  const query = useLibraryExercise(exerciseRef)
  if (!query.data && query.isFetching) return <MemberSkeleton shape="rows" label={t('training.library.loading')} />
  if (!query.data) {
    return (
      <ErrorMessage
        label={t('training.exercises.errors.load')}
        action={
          <Button type="button" variant="outline" className="min-h-11" onClick={() => void query.refetch()}>
            {t('training.club.actions.retry')}
          </Button>
        }
      />
    )
  }
  if (query.data.status === 'off')
    return <Notice data-testid="training-library-off">{t('training.exercises.library.off')}</Notice>
  if (query.data.status === 'not_found') {
    return <Notice data-testid="training-library-exercise-missing">{t('training.errors.exercise_not_found')}</Notice>
  }
  const exercise = query.data.exercise
  const shared = exercise.source !== 'outline'
  return (
    <>
      <h1 className="text-xl font-semibold" data-testid="training-library-exercise-title">
        {exercise.name}
      </h1>
      {shared && exercise.visibility === 'public' && typeof window !== 'undefined' ? (
        <ShareableAddress
          url={`${window.location.origin}${publicExerciseHref(exercise.ref)}`}
          available
          labels={shareableAddressLabels(t, t('training.library.publicPage'))}
          title={exercise.name}
          notify={flash}
          testId="training-library-exercise-public"
        />
      ) : null}
      <LibraryExerciseView exercise={exercise} />
      {shared && exercise.mine ? (
        <RatingStars
          subject="exercise"
          mine={{ used: exercise.mine.used, stars: exercise.mine.stars }}
          rate={(stars) => rateLibraryExercise(exercise.ref, stars, t('training.library.rating.error'))}
          onRated={() => client.invalidateQueries({ queryKey: [LIBRARY_EXERCISE_QUERY_KEY, exercise.ref] })}
        />
      ) : null}
      {shared && !exercise.ownClub ? (
        <ReportForm entryId={exercise.ref} subject="exercise" alreadyReported={exercise.mine?.reported === true} />
      ) : null}
      {!shared && exercise.entryId ? (
        <p className="text-sm">
          <Link href={libraryEntryHref(exercise.entryId)} className="text-primary underline">
            {t('training.exercises.library.openOutline')}
          </Link>
        </p>
      ) : null}
      <p className="text-muted-foreground text-sm">{t('training.exercises.library.loadHint')}</p>
    </>
  )
}

export function LibraryExercisePage({ exerciseRef }: { exerciseRef: string }) {
  const t = useT()
  return (
    <TrainingClubFrame>
      {() => (
        <section className="flex flex-col gap-4" aria-label={t('training.exercises.library.pageTitle')}>
          <Link href={EXERCISES_HREF} className="text-primary inline-flex min-h-11 items-center text-sm underline">
            {t('training.exercises.back')}
          </Link>
          <ExerciseBody exerciseRef={exerciseRef} />
        </section>
      )}
    </TrainingClubFrame>
  )
}
