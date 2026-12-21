'use client'
// `/club/absence-notices?groupId=…` — the coordinator's list of a group's open absence notices (absence notices spec
// J-AN03, REQ-AN07; phase 2, #1421): injuries first, then illness and other, each with the person, the dates (since,
// until or the expected return) and the sessions it covers in the next 14 days; a row opens the notice, where staff
// end or withdraw it. The group's coach, the section's coordinator and the administrator may read it; anyone else gets
// the no-access state (the list's 403 never reaches react-query). The group page links here (`club-group-absences`).
import type * as React from 'react'
import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { MemberSkeleton, StatusTag } from '@vereino/ui'
import { ActivitiesClubFrame } from './ActivitiesClubFrame'
import { noticeDates } from './AbsenceNoticesSection'
import { CATEGORY_TONE, absenceNoticeHref, useGroupAbsences, type AbsenceNoticeView } from './absence-notice-client'

function GroupNoticeRow({ notice, returnTo }: { notice: AbsenceNoticeView; returnTo: string }) {
  const t = useT()
  const locale = useLocale()
  return (
    <li data-testid="group-absence-row" className="border-t first:border-t-0">
      <Link
        href={absenceNoticeHref(notice.id, returnTo)}
        className="hover:bg-muted/50 flex min-h-11 flex-col gap-1 py-3 focus-visible:outline-2"
      >
        <span className="flex flex-wrap items-center gap-2">
          <span className="font-medium" data-testid="group-absence-name">
            {notice.personName ?? '—'}
          </span>
          <StatusTag status={notice.category ? CATEGORY_TONE[notice.category] : 'neutral'}>
            {notice.category
              ? t(`activities.absenceNotices.category.${notice.category}`)
              : t('activities.absenceNotices.group.noCategory')}
          </StatusTag>
        </span>
        <span className="text-muted-foreground text-sm">{noticeDates(notice, t, locale)}</span>
        <span className="text-muted-foreground text-sm" data-testid="group-absence-upcoming">
          {t('activities.absenceNotices.group.upcoming', { count: notice.upcomingSessions })}
        </span>
      </Link>
    </li>
  )
}

function GroupAbsences({ groupId }: { groupId: string }) {
  const t = useT()
  const pathname = usePathname()
  const query = useGroupAbsences(groupId)
  const returnTo = `${pathname}?groupId=${encodeURIComponent(groupId)}`

  let body: React.ReactNode
  if (query.data === undefined && query.isFetching) {
    body = <MemberSkeleton shape="rows" count={3} label={t('activities.absenceNotices.loading')} />
  } else if (query.isError || query.data === undefined) {
    body = (
      <p role="alert" className="text-destructive text-sm">
        {t('activities.absenceNotices.errors.load')}
      </p>
    )
  } else if (query.data === null) {
    body = (
      <p className="text-muted-foreground text-sm" data-testid="group-absences-no-access">
        {t('activities.absenceNotices.group.noAccess')}
      </p>
    )
  } else if (query.data.items.length === 0) {
    body = (
      <p className="text-muted-foreground text-sm" data-testid="group-absences-empty">
        {t('activities.absenceNotices.group.empty')}
      </p>
    )
  } else {
    body = (
      <ul className="flex flex-col" aria-labelledby="group-absences-title" data-testid="group-absences-list">
        {query.data.items.map((notice) => (
          <GroupNoticeRow key={notice.id} notice={notice} returnTo={returnTo} />
        ))}
      </ul>
    )
  }

  return (
    <section className="flex flex-col gap-4" data-testid="group-absences">
      <header className="flex flex-col gap-1">
        <Link
          href={`/club/groups/${encodeURIComponent(groupId)}`}
          className="text-primary inline-flex min-h-11 items-center self-start text-sm underline"
        >
          {t('activities.absenceNotices.group.back')}
        </Link>
        <h1 id="group-absences-title" className="text-2xl font-semibold">
          {t('activities.absenceNotices.group.title')}
        </h1>
        <p className="text-muted-foreground text-sm">{t('activities.absenceNotices.group.subtitle')}</p>
      </header>
      <div className="bg-card rounded-lg border px-4">{body}</div>
    </section>
  )
}

export function GroupAbsencesPage() {
  const t = useT()
  const search = useSearchParams()
  const groupId = search.get('groupId')
  return (
    <ActivitiesClubFrame>
      {() =>
        groupId ? (
          <GroupAbsences groupId={groupId} />
        ) : (
          <p className="text-muted-foreground text-sm" data-testid="group-absences-no-access">
            {t('activities.absenceNotices.group.noAccess')}
          </p>
        )
      }
    </ActivitiesClubFrame>
  )
}
