'use client'
// The absence notice parts of the member's session page (absence notices spec *UI* row `/club/occurrences/[id]`,
// J-AN01; #1420): a person whose declaration a notice holds shows "Absence reported: injury, until 23.12" with a link
// to the notice; otherwise "Away longer?" opens the notice form with the person and the session. The notice is read
// only for a declaration it holds — the caller's own or a ward's, which the read allows.
import * as React from 'react'
import Link from 'next/link'
import { usePathname, useSearchParams } from 'next/navigation'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { StatusTag, useVocabularyT } from '@vereino/ui'
import {
  CATEGORY_TONE,
  absenceNoticeHref,
  newAbsenceNoticeHref,
  shortDate,
  useAbsenceNotice,
} from './absence-notice-client'
import { fullName, type CalendarPerson } from './club-client'

function useReturnTo(): string {
  const pathname = usePathname()
  const search = useSearchParams().toString()
  return search ? `${pathname}?${search}` : pathname
}

export function CoveredByNotice({ noticeId, occurrenceId }: { noticeId: string; occurrenceId: string }) {
  const t = useVocabularyT(useT())
  const locale = useLocale()
  const returnTo = useReturnTo()
  const query = useAbsenceNotice(noticeId, occurrenceId)
  const notice = query.data
  const until = notice?.endsOn ?? notice?.expectedReturnOn ?? null
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm" data-testid="club-session-absence-notice">
      <span>{t('activities.absenceNotices.session.covered')}</span>
      {notice?.category ? (
        <StatusTag status={CATEGORY_TONE[notice.category]}>
          {t(`activities.absenceNotices.category.${notice.category}`)}
        </StatusTag>
      ) : null}
      {until ? (
        <span className="text-muted-foreground">
          {t('activities.absenceNotices.until', { date: shortDate(until, locale) })}
        </span>
      ) : null}
      <Link
        href={absenceNoticeHref(noticeId, returnTo)}
        className="text-primary inline-flex min-h-11 items-center underline"
      >
        {t('activities.absenceNotices.session.open')}
      </Link>
    </div>
  )
}

export function LongerAbsenceLink({ person, occurrenceId }: { person: CalendarPerson; occurrenceId: string }) {
  const t = useVocabularyT(useT())
  const returnTo = useReturnTo()
  return (
    <Link
      href={newAbsenceNoticeHref({ personId: person.personId, occurrenceId, name: fullName(person), returnTo })}
      className="text-primary inline-flex min-h-11 items-center text-sm underline"
      data-testid="club-session-longer-absence"
    >
      {t('activities.absenceNotices.session.longer')}
      <span className="sr-only"> — {person.firstName}</span>
    </Link>
  )
}
