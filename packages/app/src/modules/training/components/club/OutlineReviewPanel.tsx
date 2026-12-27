'use client'
// The review of one outline on its page (season plan and inspection pack spec phase 3, *Outline review*, *UI/UX* →
// *Review*; #2028): the status, the last review (who, when, the note — kept as history after an edit set the status
// back to draft) and "Submit for review" for an outline of a session or a recurring activity that is a draft or was
// returned. The saved version is what is submitted: the button waits while the editor holds unsaved changes, since the
// submit reloads the outline and the editor starts again from the saved state (#2042). Informational only: nothing here
// blocks the session.
import * as React from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { Button } from '@open-mercato/ui/primitives/button'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { OUTLINE_QUERY_KEY, OUTLINES_QUERY_KEY, errorText, type Outline } from './club-client'
import { ReviewStatusTag } from './ReviewStatusTag'
import { submitOutline } from './review-client'

export function OutlineReviewPanel({ outline, dirty = false }: { outline: Outline; dirty?: boolean }) {
  const t = useT()
  const locale = useLocale()
  const id = React.useId()
  const client = useQueryClient()
  const [busy, setBusy] = React.useState(false)
  const attached = Boolean(outline.occurrenceId || outline.activityId)
  const { status, note, reviewedAt, reviewerName } = outline.review
  const canSubmit = attached && (status === 'draft' || status === 'returned')
  const submit = () => {
    setBusy(true)
    void submitOutline(outline.id, t('training.review.submitError'))
      .then(async () => {
        flash(t('training.review.submitted'), 'success')
        await client.invalidateQueries({ queryKey: [OUTLINE_QUERY_KEY, outline.id] })
        await client.invalidateQueries({ queryKey: [OUTLINES_QUERY_KEY] })
      })
      .catch((error: unknown) => {
        flash(errorText(error, t('training.review.submitError')), 'error')
      })
      .finally(() => {
        setBusy(false)
      })
  }
  return (
    <section
      className="flex flex-col gap-3 rounded-lg border p-4"
      aria-labelledby={`${id}-title`}
      data-testid="training-review-panel"
    >
      <div className="flex flex-wrap items-center gap-2">
        <h2 id={`${id}-title`} className="font-semibold">
          {t('training.review.title')}
        </h2>
        <ReviewStatusTag status={status} />
      </div>
      <p className="text-muted-foreground max-w-prose text-sm">{t(`training.review.explain.${status}`)}</p>
      {note ? (
        <div className="flex flex-col gap-1" data-testid="training-review-note">
          <p className="text-sm font-medium">
            {reviewerName && reviewedAt
              ? t('training.review.noteBy', {
                  name: reviewerName,
                  date: new Date(reviewedAt).toLocaleDateString(locale),
                })
              : t('training.review.note')}
          </p>
          <p className="bg-muted max-w-prose rounded-md p-3 text-sm whitespace-pre-wrap">{note}</p>
        </div>
      ) : null}
      {attached ? null : (
        <p className="text-muted-foreground max-w-prose text-sm" data-testid="training-review-unattached">
          {t('training.review.unattached')}
        </p>
      )}
      {canSubmit ? (
        <div className="flex flex-col gap-1">
          <Button
            type="button"
            className="min-h-11 w-full sm:w-auto"
            disabled={busy || dirty}
            aria-busy={busy}
            aria-describedby={`${id}-hint`}
            onClick={submit}
            data-testid="training-review-submit"
          >
            {t('training.review.submit')}
          </Button>
          <p
            id={`${id}-hint`}
            className="text-muted-foreground text-xs"
            data-testid={dirty ? 'training-review-unsaved' : undefined}
          >
            {t(dirty ? 'training.review.unsaved' : 'training.review.savedVersion')}
          </p>
        </div>
      ) : null}
    </section>
  )
}
