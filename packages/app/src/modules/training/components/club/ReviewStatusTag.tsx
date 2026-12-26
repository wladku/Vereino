'use client'
// The review status of an outline as a tag (season plan and inspection pack spec phase 3, *UI/UX*; #2028): on the
// outline page, the outline lists (phone and panel), the review list and the inspection pack cards. A status variant,
// never `brand` (lesson `tag-brand-variant-low-contrast`).
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { StatusTag } from '@vereino/ui'
import type { OutlineReviewStatus } from '../../lib/review'

const VARIANTS = {
  draft: 'neutral',
  submitted: 'info',
  approved: 'success',
  returned: 'warning',
} as const satisfies Record<OutlineReviewStatus, 'neutral' | 'info' | 'success' | 'warning'>

export function ReviewStatusTag({ status, testId }: { status: OutlineReviewStatus; testId?: string }) {
  const t = useT()
  return (
    // The wrapper carries the status for tests: `StatusTag` passes only its `data-testid` on.
    <span className="inline-flex" data-testid={testId ?? 'training-review-status'} data-review-status={status}>
      <StatusTag status={VARIANTS[status]}>{t(`training.review.status.${status}`)}</StatusTag>
    </span>
  )
}
