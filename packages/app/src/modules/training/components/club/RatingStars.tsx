'use client'
// The 1–5 rating of a library item (training outlines spec BR-O6; exercise library BR-EX4; #685, #1690): enabled once the
// coach used it (closed a session whose outline came from the entry or holds a copy of the exercise), changeable. Used
// by the outline entry page and the shared exercise page.
import * as React from 'react'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { Button } from '@open-mercato/ui/primitives/button'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { STARS } from '../../lib/library'
import { errorText } from './club-client'

export function RatingStars({
  subject = 'outline',
  mine,
  rate,
  onRated,
}: {
  /** What is rated: a library outline entry, or a shared exercise (its own wording, #1743). */
  subject?: 'outline' | 'exercise'
  mine: { used: boolean; stars: number | null }
  rate: (stars: number) => Promise<unknown>
  onRated: () => Promise<unknown>
}) {
  const t = useT()
  const id = React.useId()
  const [busy, setBusy] = React.useState(false)
  const used = mine.used
  const current = mine.stars
  const values = Array.from({ length: STARS.max - STARS.min + 1 }, (_, index) => STARS.min + index)
  return (
    <div className="flex flex-col gap-2" data-testid="training-library-stars">
      <span className="text-sm font-semibold" id={`${id}-label`}>
        {t('training.library.rating.yours')}
      </span>
      <div role="group" aria-labelledby={`${id}-label`} className="flex flex-wrap gap-2">
        {values.map((stars) => (
          <Button
            key={stars}
            type="button"
            className="min-h-11 min-w-11"
            variant={current !== null && stars <= current ? 'default' : 'outline'}
            aria-pressed={current === stars}
            aria-label={t('training.library.rating.give', { stars })}
            disabled={!used || busy}
            onClick={() => {
              setBusy(true)
              void rate(stars)
                .then(() => {
                  flash(t('training.library.rating.saved'), 'success')
                  return onRated()
                })
                .catch((error: unknown) => {
                  flash(errorText(error, t('training.library.rating.error')), 'error')
                })
                .finally(() => {
                  setBusy(false)
                })
            }}
            data-testid={`training-library-star-${String(stars)}`}
          >
            {'★'.repeat(stars)}
          </Button>
        ))}
      </div>
      {used ? null : (
        <p className="text-muted-foreground text-sm" data-testid="training-library-rate-after-use">
          {t(subject === 'exercise' ? 'training.library.rating.exerciseAfterUse' : 'training.library.rating.afterUse')}
        </p>
      )}
    </div>
  )
}
