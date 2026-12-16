'use client'
// The absence notice on a row of the coach's attendance list (absence notices spec *UI* row
// `/club/occurrences/[id]/attendance`, J-AN02, J-AN05; REQ-AN06; #1420): the tag "Excused · injury" with the planned
// return; a tap shows the note and who reported it (the read is logged on the server, DD-AN06) and "Came back", which
// ends the notice from today. A row without a notice offers "Report an absence" for a parent who phoned (J-AN05).
import * as React from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useQueryClient } from '@tanstack/react-query'
import { surfaceRecordConflict } from '@open-mercato/ui/backend/conflicts'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { Button } from '@open-mercato/ui/primitives/button'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { StatusTag, useClubToday, useVocabularyT } from '@vereino/ui'
import {
  CATEGORY_TONE,
  endAbsenceNotice,
  newAbsenceNoticeHref,
  shortDate,
  useAbsenceNotice,
} from './absence-notice-client'
import { ATTENDANCE_LIST_QUERY_KEY, errorText, type AttendanceRow } from './club-client'

type RowNotice = NonNullable<AttendanceRow['absenceNotice']>

function NoticeDetails({ notice, occurrenceId, name }: { notice: RowNotice; occurrenceId: string; name: string }) {
  const t = useVocabularyT(useT())
  const today = useClubToday()
  const queryClient = useQueryClient()
  const query = useAbsenceNotice(notice.id, occurrenceId)
  const [busy, setBusy] = React.useState(false)
  const detail = query.data
  const cameBack = async () => {
    if (!detail) return
    setBusy(true)
    try {
      await endAbsenceNotice(detail.id, null, detail.updatedAt, t('activities.absenceNotices.form.errors.save'))
      flash(t('activities.absenceNotices.attendance.cameBackDone', { name }), 'success')
      await queryClient.invalidateQueries({ queryKey: [ATTENDANCE_LIST_QUERY_KEY, occurrenceId] })
      await queryClient.invalidateQueries({ queryKey: ['activities-absence-notice'] })
    } catch (error: unknown) {
      if (!surfaceRecordConflict(error, t, { onRefresh: () => void query.refetch() })) {
        flash(errorText(error, t('activities.absenceNotices.form.errors.save')), 'error')
      }
    } finally {
      setBusy(false)
    }
  }
  if (!detail) {
    return (
      <p className="text-muted-foreground text-sm">
        {query.isFetching ? t('activities.absenceNotices.loading') : t('activities.absenceNotices.errors.load')}
      </p>
    )
  }
  return (
    <div className="flex flex-col gap-2 rounded-md border p-3 text-sm" data-testid="club-attendance-notice-details">
      {detail.note ? (
        <p className="break-words" data-testid="club-attendance-notice-note">
          {detail.note}
        </p>
      ) : (
        <p className="text-muted-foreground">{t('activities.absenceNotices.attendance.noNote')}</p>
      )}
      {detail.reportedByName ? (
        <p className="text-muted-foreground text-xs">
          {t('activities.absenceNotices.reportedBy', { name: detail.reportedByName })}
        </p>
      ) : null}
      {detail.status === 'active' && detail.startsOn < today ? (
        <Button
          type="button"
          variant="outline"
          className="min-h-11 self-start"
          disabled={busy}
          onClick={() => void cameBack()}
          data-testid="club-attendance-notice-came-back"
        >
          {t('activities.absenceNotices.attendance.cameBack')}
          <span className="sr-only"> — {name}</span>
        </Button>
      ) : null}
    </div>
  )
}

export function AttendanceNoticeTag({
  notice,
  occurrenceId,
  name,
}: {
  notice: RowNotice
  occurrenceId: string
  name: string
}) {
  const t = useVocabularyT(useT())
  const locale = useLocale()
  const [open, setOpen] = React.useState(false)
  const detailsId = React.useId()
  const until = notice.endsOn ?? notice.expectedReturnOn
  return (
    <div className="flex flex-col gap-2" data-testid="club-attendance-notice">
      <button
        type="button"
        className="flex min-h-11 flex-wrap items-center gap-2 self-start text-left"
        aria-expanded={open}
        aria-controls={detailsId}
        onClick={() => {
          setOpen((value) => !value)
        }}
        data-testid="club-attendance-notice-tag"
      >
        <StatusTag status={notice.category ? CATEGORY_TONE[notice.category] : 'neutral'}>
          {notice.category
            ? t('activities.absenceNotices.attendance.excusedWith', {
                category: t(`activities.absenceNotices.category.${notice.category}`),
              })
            : t('activities.absenceNotices.attendance.excused')}
        </StatusTag>
        {until ? (
          <span className="text-muted-foreground text-sm">
            {t('activities.absenceNotices.until', { date: shortDate(until, locale) })}
          </span>
        ) : null}
        <span className="sr-only">{t('activities.absenceNotices.attendance.details', { name })}</span>
      </button>
      <div id={detailsId}>
        {open ? <NoticeDetails notice={notice} occurrenceId={occurrenceId} name={name} /> : null}
      </div>
    </div>
  )
}

export function ReportForRowLink({
  row,
  occurrenceId,
  name,
}: {
  row: AttendanceRow
  occurrenceId: string
  name: string
}) {
  const t = useVocabularyT(useT())
  const pathname = usePathname()
  return (
    <Link
      href={newAbsenceNoticeHref({ personId: row.personId, occurrenceId, name, returnTo: pathname })}
      className="text-primary inline-flex min-h-11 items-center self-start text-sm underline"
      data-testid="club-attendance-report-absence"
    >
      {t('activities.absenceNotices.attendance.report')}
      <span className="sr-only"> — {name}</span>
    </Link>
  )
}
