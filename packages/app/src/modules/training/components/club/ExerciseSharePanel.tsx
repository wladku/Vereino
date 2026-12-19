'use client'
// Sharing an exercise in the library (exercise library spec J-EX04, BR-EX3, DD-EX08, DD-EX09, DD-EX11; REQ-EX05; phase 3,
// #1690): on the exercise's page, for whoever may change it, while the library is on. The coach picks "clubs on Vereino"
// or "public" up to the club's widest level, accepts the library terms of the current version (once) and, for an
// exercise with an image, confirms the rights to it (⚠ L-EX4). A shared exercise shows its level and version, says when
// it changed after it was shared ("publish again") or when reports hid it or the operator removed it, and can be
// withdrawn. The author's name shows only with their name consent. Mirrors the outline's `PublishPanel`.
import * as React from 'react'
import Link from 'next/link'
import { useQueryClient } from '@tanstack/react-query'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { Button } from '@open-mercato/ui/primitives/button'
import { Label } from '@open-mercato/ui/primitives/label'
import type { useT } from '@open-mercato/shared/lib/i18n/context'
import { StatusTag } from '@vereino/ui'
import type { PublishVisibility } from '../../lib/library'
import {
  EXERCISE_QUERY_KEY,
  libraryExerciseHref,
  publishExercise,
  withdrawExercise,
  type Exercise,
} from '../exercise-client'
import { errorText } from './club-client'
import { publishOptions } from './library-client'

type Translate = ReturnType<typeof useT>

export function ExerciseSharePanel({ exercise, t }: { exercise: Exercise; t: Translate }) {
  const id = React.useId()
  const client = useQueryClient()
  const sharing = exercise.sharing
  const options = publishOptions(sharing?.maxVisibility ?? 'club')
  const published = sharing?.publication ?? null
  const [visibility, setVisibility] = React.useState<PublishVisibility>(published?.visibility ?? options[0] ?? 'clubs')
  const [terms, setTerms] = React.useState(false)
  const [rights, setRights] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  if (!sharing?.enabled || !exercise.editable) return null
  const needsRights = exercise.imageUrl !== null
  const ready = (sharing.termsAccepted || terms) && (!needsRights || rights)
  const run = (action: () => Promise<string>, failure: string) => {
    setBusy(true)
    void action()
      .then(async (message) => {
        flash(message, 'success')
        await client.invalidateQueries({ queryKey: [EXERCISE_QUERY_KEY, exercise.id] })
      })
      .catch((error: unknown) => {
        flash(errorText(error, failure), 'error')
      })
      .finally(() => {
        setBusy(false)
      })
  }
  return (
    <section
      className="flex flex-col gap-3 rounded-lg border p-4"
      aria-labelledby={`${id}-title`}
      data-testid="training-exercise-share-panel"
    >
      <h2 id={`${id}-title`} className="font-semibold">
        {t('training.exercises.share.title')}
      </h2>
      {published ? (
        <div className="flex flex-col gap-2 text-sm" data-testid="training-exercise-share-state">
          <p className="flex flex-wrap items-center gap-2">
            <StatusTag status={published.visibility === 'public' ? 'success' : 'info'}>
              {t(`training.library.visibility.${published.visibility}`)}
            </StatusTag>
            <span>{t('training.exercises.share.version', { version: published.version })}</span>
            {published.status === 'listed' ? (
              <Link href={libraryExerciseHref(published.sharedId)} className="text-primary underline">
                {t('training.exercises.share.open')}
              </Link>
            ) : null}
          </p>
          {published.status !== 'listed' ? (
            <p data-testid="training-exercise-share-moderated">
              <StatusTag status={published.status === 'removed' ? 'error' : 'warning'}>
                {t(`training.exercises.share.status.${published.status}`)}
              </StatusTag>
            </p>
          ) : null}
          {published.stale ? (
            <p className="text-muted-foreground" data-testid="training-exercise-share-stale">
              {t('training.exercises.share.stale')}
            </p>
          ) : null}
        </div>
      ) : (
        <p className="text-muted-foreground text-sm" data-testid="training-exercise-share-state">
          {t('training.exercises.share.clubOnly')}
        </p>
      )}
      {options.length === 0 ? (
        <p className="text-muted-foreground text-sm" data-testid="training-exercise-share-club-level">
          {t('training.exercises.share.clubLevel')}
        </p>
      ) : (
        <>
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${id}-visibility`}>{t('training.publish.visibility')}</Label>
            <select
              id={`${id}-visibility`}
              className="border-input bg-background focus-visible:ring-ring min-h-11 rounded-md border px-3 text-base focus-visible:ring-2 focus-visible:outline-none"
              value={visibility}
              onChange={(event) => {
                setVisibility(event.target.value as PublishVisibility)
              }}
              data-testid="training-exercise-share-visibility"
            >
              {options.map((option) => (
                <option key={option} value={option}>
                  {t(`training.library.visibility.${option}`)}
                </option>
              ))}
            </select>
          </div>
          {sharing.termsAccepted ? null : (
            <label className="flex min-h-11 items-start gap-3 text-sm">
              <input
                type="checkbox"
                className="mt-1 h-5 w-5"
                checked={terms}
                onChange={(event) => {
                  setTerms(event.target.checked)
                }}
                data-testid="training-exercise-share-terms"
              />
              <span>{t('training.exercises.share.terms')}</span>
            </label>
          )}
          {needsRights ? (
            <label className="flex min-h-11 items-start gap-3 text-sm">
              <input
                type="checkbox"
                className="mt-1 h-5 w-5"
                checked={rights}
                onChange={(event) => {
                  setRights(event.target.checked)
                }}
                data-testid="training-exercise-share-rights"
              />
              <span>{t('training.exercises.share.imageRights')}</span>
            </label>
          ) : null}
          <p className="text-muted-foreground text-xs">{t('training.exercises.share.note')}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              className="min-h-11"
              disabled={busy || !ready}
              onClick={() => {
                run(async () => {
                  const result = await publishExercise(
                    exercise.id,
                    {
                      visibility,
                      ...(sharing.termsAccepted ? {} : { acceptTerms: true }),
                      ...(needsRights ? { confirmImageRights: true } : {}),
                    },
                    t('training.exercises.share.error'),
                  )
                  return result.droppedAgeCategories.length > 0
                    ? t('training.exercises.share.doneDropped', { categories: result.droppedAgeCategories.join(', ') })
                    : t('training.exercises.share.done')
                }, t('training.exercises.share.error'))
              }}
              data-testid="training-exercise-share-submit"
            >
              {t(published ? 'training.exercises.share.update' : 'training.exercises.share.submit')}
            </Button>
            {published ? (
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                disabled={busy}
                onClick={() => {
                  run(async () => {
                    await withdrawExercise(exercise.id, t('training.exercises.share.withdrawError'))
                    return t('training.exercises.share.withdrawn')
                  }, t('training.exercises.share.withdrawError'))
                }}
                data-testid="training-exercise-share-withdraw"
              >
                {t('training.exercises.share.withdraw')}
              </Button>
            ) : null}
          </div>
        </>
      )}
    </section>
  )
}
