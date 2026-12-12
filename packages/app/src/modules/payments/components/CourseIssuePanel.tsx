'use client'
// The course panel of a course fee's edit page (course fees spec J-CF01, DD-CF07; REQ-CF01, REQ-CF02; #1489): the
// course's sessions and term, a warning when the group's calendar has fewer planned sessions in the term than the
// course promises, the rules parents are told (a missed or cancelled session reduces nothing; a price change keeps
// issued charges), and "Issue course charges" — one request, answered "Created X, skipped Y". The daily job issues
// the same charges while automatic generation is on; the run shows in the generation list, where it can be undone.
// It names the instalments of a course paid in parts and links to the course overview (#1491).
import * as React from 'react'
import Link from 'next/link'
import { useQueryClient } from '@tanstack/react-query'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { apiCallOrThrow } from '@open-mercato/ui/backend/utils/apiCall'
import { Alert } from '@open-mercato/ui/primitives/alert'
import { Button } from '@open-mercato/ui/primitives/button'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { FEES_HREF, courseSessionsText, courseTermText, errorCode, errorMessage, type FeeRow } from './client-helpers'

type IssueSummary = { generationId: string; created: number; skipped: number; payerMissing: number }

export function CourseIssuePanel({ fee }: { fee: FeeRow }) {
  const t = useT()
  const locale = useLocale()
  const queryClient = useQueryClient()
  const headingId = React.useId()
  const [pending, setPending] = React.useState(false)
  const [problem, setProblem] = React.useState<string | null>(null)
  const sessions = fee.sessionCount ?? 0
  const planned = fee.plannedSessions ?? null
  const term = fee.validFrom && fee.validTo ? courseTermText(fee.validFrom, fee.validTo, locale) : null

  const issue = async () => {
    setPending(true)
    setProblem(null)
    try {
      const call = await apiCallOrThrow<IssueSummary>(
        `/api/payments/fees/${encodeURIComponent(fee.id)}/course-charges`,
        { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' },
        { errorMessage: t('payments.course.issue.error') },
      )
      const summary = call.result
      if (summary) {
        flash(
          t('payments.course.issue.done', {
            created: summary.created,
            skipped: summary.skipped,
            payerMissing: summary.payerMissing,
          }),
          'success',
        )
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['payments-charge-generations'] }),
        queryClient.invalidateQueries({ queryKey: ['payments-charges'] }),
      ])
    } catch (error: unknown) {
      const code = errorCode(error)
      setProblem(
        code === 'course_fee_not_issuable' || code === 'generation_in_progress'
          ? t(`payments.errors.${code}`)
          : errorMessage(error, t('payments.course.issue.error')),
      )
    } finally {
      setPending(false)
    }
  }

  return (
    <section
      aria-labelledby={headingId}
      className="bg-card flex flex-col gap-3 rounded-lg border p-4"
      data-testid="course-issue-panel"
    >
      <h2 id={headingId} className="text-lg font-semibold">
        {t('payments.course.issue.title')}
      </h2>
      <p className="text-sm" data-testid="course-issue-summary">
        {[
          courseSessionsText(t, sessions, locale),
          term,
          fee.instalments?.length ? t('payments.course.overview.instalments', { count: fee.instalments.length }) : null,
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      {planned !== null && planned < sessions ? (
        <Alert style="light" status="warning" data-testid="course-sessions-warning">
          {t('payments.course.issue.fewerSessions', { planned, sessions })}
        </Alert>
      ) : null}
      <ul className="text-muted-foreground list-disc pl-5 text-sm">
        <li>{t('payments.course.issue.rule.missed')}</li>
        <li>{t('payments.course.issue.rule.price')}</li>
        <li>{t('payments.course.issue.rule.daily')}</li>
      </ul>
      {problem ? (
        <p role="alert" className="text-destructive text-sm" data-testid="course-issue-error">
          {problem}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          onClick={() => {
            void issue()
          }}
          disabled={pending}
          data-testid="course-issue"
        >
          {pending ? t('payments.course.issue.pending') : t('payments.course.issue.action')}
        </Button>
        <Link
          className="text-primary text-sm underline underline-offset-4"
          href={`${FEES_HREF}/${encodeURIComponent(fee.id)}/course`}
          data-testid="course-overview-link"
        >
          {t('payments.course.overview.open')}
        </Link>
      </div>
    </section>
  )
}
