'use client'
// The "Absences" section of a person's member page (absence notices spec *UI* row `/club/wards/[personId]` and
// `/club/profile`; REQ-AN01, REQ-AN02; #1420): the person's notices — category, dates, status — each opening its page,
// and "Report an absence". Mounted by the `activities` widgets on `people`'s spots, so `people` never imports
// `activities`. Before its first read it checks `activities.attendance.declare` (the list's feature), so a caller
// without it sees nothing and no refused call (lesson `club-spot-widgets-hide-themselves-when-refused`).
import type * as React from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { Button } from '@open-mercato/ui/primitives/button'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { MemberSkeleton, StatusTag } from '@vereino/ui'
import {
  CATEGORY_TONE,
  absenceNoticeHref,
  newAbsenceNoticeHref,
  shortDate,
  useAbsenceNotices,
  type AbsenceNoticeView,
} from './absence-notice-client'

const DECLARE_FEATURE = 'activities.attendance.declare'

export function useMayDeclare(): boolean | null {
  const query = useQuery({
    queryKey: ['feature-check', DECLARE_FEATURE],
    staleTime: 5 * 60 * 1000,
    queryFn: async () => {
      const call = await apiCall<{ granted?: unknown[] }>('/api/auth/feature-check', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ features: [DECLARE_FEATURE] }),
      })
      const granted = call.ok && Array.isArray(call.result?.granted) ? call.result.granted.map(String) : []
      return granted.some((entry) => entry === '*' || entry === DECLARE_FEATURE || entry === 'activities.*')
    },
  })
  return query.data ?? null
}

export function noticeDates(notice: AbsenceNoticeView, t: ReturnType<typeof useT>, locale: string): string {
  const from = shortDate(notice.startsOn, locale)
  if (notice.endsOn && notice.endsOn !== notice.startsOn) {
    return t('activities.absenceNotices.dates.range', { from, to: shortDate(notice.endsOn, locale) })
  }
  if (notice.endsOn) return from
  return notice.expectedReturnOn
    ? t('activities.absenceNotices.dates.openReturn', { from, date: shortDate(notice.expectedReturnOn, locale) })
    : t('activities.absenceNotices.dates.open', { from })
}

function NoticeRow({ notice, returnTo }: { notice: AbsenceNoticeView; returnTo: string }) {
  const t = useT()
  const locale = useLocale()
  return (
    <li className="flex flex-col gap-1 border-t pt-3 first:border-t-0 first:pt-0" data-testid="absence-notice-row">
      <Link
        href={absenceNoticeHref(notice.id, returnTo)}
        className="text-primary inline-flex min-h-11 flex-wrap items-center gap-2 font-medium underline"
      >
        {notice.category ? (
          <StatusTag status={CATEGORY_TONE[notice.category]}>
            {t(`activities.absenceNotices.category.${notice.category}`)}
          </StatusTag>
        ) : null}
        <span>{noticeDates(notice, t, locale)}</span>
      </Link>
      {!notice.open ? (
        <span className="text-muted-foreground text-xs">{t(`activities.absenceNotices.status.${notice.status}`)}</span>
      ) : null}
    </li>
  )
}

export function AbsenceNoticesSection({ personId, testId }: { personId: string; testId: string }) {
  const t = useT()
  const pathname = usePathname()
  const mayDeclare = useMayDeclare()
  const query = useAbsenceNotices(personId, mayDeclare === true)
  // `null`: the list was refused (a lapsed club, #1727); the section stays hidden like for a person who may not declare.
  if (mayDeclare !== true || query.data === null) return null
  const headingId = `${testId}-title`

  let body: React.ReactNode
  if (!query.data && query.isFetching) {
    body = <MemberSkeleton shape="rows" count={1} label={t('activities.absenceNotices.loading')} />
  } else if (!query.data) {
    body = <p className="text-muted-foreground text-sm">{t('activities.absenceNotices.errors.load')}</p>
  } else if (query.data.length === 0) {
    body = <p className="text-muted-foreground text-sm">{t('activities.absenceNotices.empty')}</p>
  } else {
    body = (
      <ul className="flex flex-col gap-3" aria-labelledby={headingId}>
        {query.data.map((notice) => (
          <NoticeRow key={notice.id} notice={notice} returnTo={pathname} />
        ))}
      </ul>
    )
  }
  return (
    <section
      aria-labelledby={headingId}
      className="bg-card flex flex-col gap-3 rounded-lg border p-4"
      data-testid={testId}
    >
      <h2 id={headingId} className="text-lg font-semibold">
        {t('activities.absenceNotices.title')}
      </h2>
      {body}
      <div>
        <Button asChild variant="outline" className="min-h-11">
          <Link href={newAbsenceNoticeHref({ personId, returnTo: pathname })} data-testid="absence-notice-report">
            {t('activities.absenceNotices.report')}
          </Link>
        </Button>
      </div>
    </section>
  )
}
