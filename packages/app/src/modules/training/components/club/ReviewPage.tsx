'use client'
// `/club/training/review` — the coordinator's review list (season plan and inspection pack spec phase 3, *UI/UX* →
// *Review*, design choices 5 and 6; #2028): the submitted outlines of the sections the caller coordinates (every
// section for the club administrator), the longest-waiting first, each with "Approve" and "Return" (a note is needed to
// return it); "Approved" and "Returned" list the reviewed ones. Never a draft. A review sends the `updatedAt` of the
// outline as listed, so an outline changed meanwhile answers "changed since you opened it" and the list reloads.
// States: loading, error with retry, empty, saving.
import * as React from 'react'
import Link from 'next/link'
import { useQueryClient } from '@tanstack/react-query'
import { ErrorMessage } from '@open-mercato/ui/backend/detail'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { Button } from '@open-mercato/ui/primitives/button'
import { Label } from '@open-mercato/ui/primitives/label'
import { SegmentedControl, SegmentedControlItem } from '@open-mercato/ui/primitives/segmented-control'
import { Textarea } from '@open-mercato/ui/primitives/textarea'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { FieldErrorMessage, MemberSkeleton, fieldProblemProps, type FieldProblem } from '@vereino/ui'
import { REVIEW_LIST_STATUSES, REVIEW_NOTE_MAX, type OutlineReviewStatus, type ReviewDecision } from '../../lib/review'
import {
  OUTLINES_HREF,
  OUTLINES_QUERY_KEY,
  OUTLINE_QUERY_KEY,
  errorText,
  outlineHref,
  useOutlinePages,
  type OutlineListItem,
} from './club-client'
import { ReviewStatusTag } from './ReviewStatusTag'
import { reviewOutline } from './review-client'
import { TrainingClubFrame } from './TrainingClubFrame'

function ReviewCard({ item }: { item: OutlineListItem }) {
  const t = useT()
  const locale = useLocale()
  const id = React.useId()
  const client = useQueryClient()
  const noteId = `${id}-note`
  const [note, setNote] = React.useState('')
  const [problems, setProblems] = React.useState<FieldProblem[]>([])
  const [busy, setBusy] = React.useState(false)
  const noteRef = React.useRef<HTMLTextAreaElement>(null)
  const status = item.reviewStatus ?? 'submitted'
  const decide = (decision: ReviewDecision) => {
    if (decision === 'return' && note.trim().length === 0) {
      setProblems([{ fieldId: noteId, message: t('training.review.noteRequired') }])
      noteRef.current?.focus()
      return
    }
    setBusy(true)
    const failure = t('training.review.reviewError')
    void reviewOutline(item.id, { decision, note, updatedAt: item.updatedAt ?? '' }, failure)
      .then(() => {
        flash(t(decision === 'approve' ? 'training.review.approved' : 'training.review.returned'), 'success')
      })
      .catch((error: unknown) => {
        flash(errorText(error, failure), 'error')
      })
      .finally(async () => {
        setBusy(false)
        await client.invalidateQueries({ queryKey: [OUTLINES_QUERY_KEY] })
        await client.invalidateQueries({ queryKey: [OUTLINE_QUERY_KEY, item.id] })
      })
  }
  return (
    <li
      className="bg-card flex flex-col gap-3 rounded-lg border p-4"
      data-testid="training-review-card"
      data-outline-id={item.id}
    >
      <div className="flex flex-col gap-1">
        <Link
          href={outlineHref(item.id)}
          className="focus-visible:ring-ring min-h-11 font-semibold underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:outline-none"
        >
          {item.topic}
        </Link>
        <span className="text-muted-foreground text-sm">
          {[
            item.groupName,
            item.sessionDate ? new Date(`${item.sessionDate}T12:00:00`).toLocaleDateString(locale) : null,
            item.authorName,
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
        <span className="flex flex-wrap gap-2">
          <ReviewStatusTag status={status} />
        </span>
      </div>
      {status === 'submitted' ? (
        <div className="flex flex-col gap-2">
          <Label htmlFor={noteId}>{t('training.review.noteLabel')}</Label>
          <Textarea
            id={noteId}
            ref={noteRef}
            value={note}
            maxLength={REVIEW_NOTE_MAX}
            rows={3}
            onChange={(event) => {
              setNote(event.target.value)
              if (event.target.value.trim()) setProblems([])
            }}
            {...fieldProblemProps(problems, noteId, `${noteId}-hint`)}
            data-testid="training-review-note-input"
          />
          <p id={`${noteId}-hint`} className="text-muted-foreground text-xs">
            {t('training.review.noteHint')}
          </p>
          <FieldErrorMessage
            fieldId={noteId}
            message={problems[0]?.message ?? null}
            data-testid="training-review-note-error"
          />
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              className="min-h-11"
              disabled={busy}
              aria-busy={busy}
              onClick={() => {
                decide('approve')
              }}
              data-testid="training-review-approve"
            >
              {t('training.review.approve')}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={busy}
              onClick={() => {
                decide('return')
              }}
              data-testid="training-review-return"
            >
              {t('training.review.return')}
            </Button>
          </div>
        </div>
      ) : null}
    </li>
  )
}

function Review() {
  const t = useT()
  const [status, setStatus] = React.useState<OutlineReviewStatus>('submitted')
  const query = useOutlinePages({ view: 'review', search: '', ageCategory: '', part: '', reviewStatus: status })
  const items = query.data?.pages.flatMap((page) => page.items) ?? []

  let body: React.ReactNode
  if (!query.data && query.isFetching) {
    body = <MemberSkeleton shape="rows" label={t('training.review.loading')} />
  } else if (!query.data) {
    body = (
      <ErrorMessage
        label={t('training.review.errors.load')}
        action={
          <Button type="button" variant="outline" className="min-h-11" onClick={() => void query.refetch()}>
            {t('training.club.actions.retry')}
          </Button>
        }
      />
    )
  } else if (items.length === 0) {
    body = (
      <p className="text-muted-foreground" data-testid="training-review-empty">
        {t(`training.review.empty.${status}`)}
      </p>
    )
  } else {
    body = (
      <>
        <ul className="flex flex-col gap-3" data-testid="training-review-list">
          {items.map((item) => (
            <ReviewCard key={`${item.id}:${item.updatedAt ?? ''}`} item={item} />
          ))}
        </ul>
        {query.hasNextPage ? (
          <Button
            type="button"
            variant="outline"
            className="min-h-11 w-full sm:w-auto"
            disabled={query.isFetchingNextPage}
            aria-busy={query.isFetchingNextPage}
            onClick={() => void query.fetchNextPage()}
            data-testid="training-review-more"
          >
            {t('training.list.more')}
          </Button>
        ) : null}
      </>
    )
  }

  return (
    <section className="flex flex-col gap-4" aria-labelledby="training-review-heading">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 id="training-review-heading" className="text-xl font-semibold">
          {t('training.review.listTitle')}
        </h1>
        <Button asChild variant="outline" className="min-h-11">
          <Link href={OUTLINES_HREF}>{t('training.inspection.back')}</Link>
        </Button>
      </div>
      <p className="text-muted-foreground max-w-prose text-sm">{t('training.review.intro')}</p>
      <SegmentedControl
        value={status}
        onValueChange={(value: string) => {
          const next = REVIEW_LIST_STATUSES.find((entry) => entry === value)
          if (next) setStatus(next)
        }}
        aria-label={t('training.review.statusFilter')}
        // #2038: the Polish labels do not fit one row of a 320 px phone; the track wraps there and each row fills it.
        className="flex h-auto w-full max-w-full flex-wrap sm:inline-flex sm:w-fit"
        data-testid="training-review-statuses"
      >
        {REVIEW_LIST_STATUSES.map((entry) => (
          <SegmentedControlItem
            key={entry}
            value={entry}
            className="h-11 flex-auto px-3 sm:flex-none sm:px-4"
            data-testid={`training-review-status-${entry}`}
          >
            {t(`training.review.status.${entry}`)}
          </SegmentedControlItem>
        ))}
      </SegmentedControl>
      {body}
    </section>
  )
}

export function ReviewPage() {
  return <TrainingClubFrame>{() => <Review />}</TrainingClubFrame>
}
