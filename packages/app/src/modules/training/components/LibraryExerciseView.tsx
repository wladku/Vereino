'use client'
// The read view of a library exercise (exercise library spec `/club/training/library/exercises/[ref]` and
// `/library/e/[id]`, J-EX03, J-EX05; REQ-EX03, REQ-EX05, REQ-EX06; phase 3, #1690): the credit (the club, the author's
// "First L." only with consent, "adapted from" the first club; a starter exercise names the programme it is based on),
// the licence, the rating and uses, the tags of a shared exercise (or the outline's topic and age category for an
// exercise of an outline), then the fields and the image. Used on the member page and the public page; text is
// rendered as text (React escapes it).
import * as React from 'react'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { disciplineTemplate } from '@vereino/core'
import { useClubVocabularyT } from '@vereino/ui'
import type { LibraryExercise } from './exercise-client'
import { CreditLine, RatingLine } from './LibraryEntryView'

const LICENCE_URL = 'https://creativecommons.org/licenses/by-sa/4.0/'

export function LibraryExerciseView({ exercise }: { exercise: LibraryExercise }) {
  const t = useClubVocabularyT(useT(), apiCall)
  const tags = exercise.tags
  const label = (list: string, value: string) =>
    t(`training.exerciseTags.${exercise.discipline}.${list}.${value}`, value)
  const ageLabels = new Map(
    disciplineTemplate(exercise.discipline).ageCategories.map((item) => [item.value, item.label]),
  )
  const facts: Array<[string, string]> = []
  if (exercise.source === 'outline') {
    if (exercise.topic) facts.push([t('training.exercises.library.outlineTopic'), exercise.topic])
    if (exercise.ageCategory) facts.push([t('training.outline.fields.ageCategory'), exercise.ageCategory])
  }
  facts.push([
    t('training.exercises.fields.discipline'),
    t(`training.exercises.disciplines.${exercise.discipline}`, exercise.discipline),
  ])
  if (tags) {
    if (tags.parts.length > 0) {
      facts.push([
        t('training.exercises.fields.parts'),
        tags.parts.map((part) => t(`training.outline.parts.${part}`)).join(', '),
      ])
    }
    if (tags.ageCategories.length > 0) {
      facts.push([
        t('training.exercises.fields.ageCategories'),
        tags.ageCategories.map((value) => ageLabels.get(value) ?? value).join(', '),
      ])
    }
    if (tags.topics.length > 0) {
      facts.push([t('training.exercises.fields.topics'), tags.topics.map((value) => label('topics', value)).join(', ')])
    }
    if (tags.equipment.length > 0) {
      facts.push([
        t('training.exercises.fields.equipment'),
        tags.equipment.map((value) => label('equipment', value)).join(', '),
      ])
    }
    if (tags.playersMin !== null && tags.playersMax !== null) {
      facts.push([
        t('training.exercises.filters.players'),
        t('training.exercises.playersRange', { from: tags.playersMin, to: tags.playersMax }),
      ])
    }
  }
  const credit = { clubName: exercise.clubName, authorName: exercise.authorName, adaptedFrom: null }
  return (
    <div className="flex flex-col gap-4" data-testid="training-library-exercise-view">
      <div className="flex flex-col gap-1">
        <span className="text-muted-foreground flex flex-wrap items-center gap-2 text-sm">
          {t(`training.exercises.library.source.${exercise.source}`)}
          {exercise.version !== null
            ? ` · ${t('training.exercises.share.version', { version: exercise.version })}`
            : null}
        </span>
        <CreditLine credit={credit} />
        {exercise.sourceNote ? (
          <span className="text-muted-foreground text-sm" data-testid="training-library-source-note">
            {t('training.exercises.library.sourceNote', { source: exercise.sourceNote })}
          </span>
        ) : null}
        <RatingLine entry={exercise} />
        <span className="text-muted-foreground text-xs" data-testid="training-library-licence">
          {t('training.library.licence', { licence: 'CC BY-SA 4.0' })}{' '}
          <a href={LICENCE_URL} className="text-primary underline" rel="license noopener noreferrer" target="_blank">
            {t('training.library.licenceLink')}
          </a>
        </span>
      </div>
      <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-1">
          <dt className="text-muted-foreground text-xs">{t('training.outline.fields.duration')}</dt>
          <dd className="text-sm">{t('training.outline.minutesShort', { minutes: exercise.minutes })}</dd>
        </div>
        {facts.map(([name, value]) => (
          <div key={name} className="flex min-w-0 flex-col gap-1">
            <dt className="text-muted-foreground text-xs">{name}</dt>
            <dd className="text-sm break-words">{value}</dd>
          </div>
        ))}
      </dl>
      {exercise.organisation ? (
        <div className="flex flex-col gap-1">
          <span className="text-muted-foreground text-xs">{t('training.outline.fields.organisation')}</span>
          <p className="text-sm whitespace-pre-line">{exercise.organisation}</p>
        </div>
      ) : null}
      {exercise.coachingPoints ? (
        <div className="flex flex-col gap-1">
          <span className="text-muted-foreground text-xs">{t('training.outline.fields.coachingPoints')}</span>
          <p className="text-sm whitespace-pre-line">{exercise.coachingPoints}</p>
        </div>
      ) : null}
      {exercise.imageUrl ? (
        // A route of this module (signed-in or public); the platform image optimizer cannot forward the session.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={exercise.imageUrl}
          alt={t('training.outline.imageAlt', { name: exercise.name })}
          className="max-h-64 w-full rounded-md border object-contain"
          loading="lazy"
          data-testid="training-library-image"
        />
      ) : null}
    </div>
  )
}
