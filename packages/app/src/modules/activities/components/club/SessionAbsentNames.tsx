'use client'
// The absent children named under the count of "Running the session" on `/club/occurrences/[id]` (#1469): "Absent:
// Julia Kowalska (illness), Tymon Wiśniewski" — the participants the summary counts as "no", with the category of
// their absence notice as the attendance list shows it (REQ-AN06), never the note. Read from the coach's attendance
// list (the same route and cache entry as M-05 and the match squad), and only when the summary counts someone absent;
// each name opens the attendance list. Nothing shows while loading or when the read fails: the count stays above.
import * as React from 'react'
import Link from 'next/link'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { useVocabularyT } from '@vereino/ui'
import { absentCount, namedAbsences } from '../../lib/session-absences'
import { attendanceHref, useAttendanceList, type CalendarSummary } from './club-client'

export function SessionAbsentNames({ occurrenceId, summary }: { occurrenceId: string; summary: CalendarSummary }) {
  const t = useVocabularyT(useT())
  const locale = useLocale()
  const list = useAttendanceList(occurrenceId, absentCount(summary) > 0)
  if (list.data?.status !== 'ok') return null
  const absences = namedAbsences(list.data.list.rows, t('activities.common.empty'))
  if (absences.length === 0) return null
  const href = attendanceHref(occurrenceId)
  return (
    <p className="text-sm" data-testid="club-session-absent">
      {t('activities.club.session.absentNames')}{' '}
      {absences.map((absence, index) => (
        <React.Fragment key={absence.personId}>
          <span data-testid="club-session-absent-person" data-person-id={absence.personId}>
            <Link href={href} className="text-primary underline">
              {absence.name}
            </Link>
            {absence.category
              ? ` (${t(`activities.absenceNotices.category.${absence.category}`).toLocaleLowerCase(locale)})`
              : null}
          </span>
          {index < absences.length - 1 ? ', ' : null}
        </React.Fragment>
      ))}
    </p>
  )
}
