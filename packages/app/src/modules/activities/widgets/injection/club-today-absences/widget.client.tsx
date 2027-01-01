'use client'
// "Reported absences" on `/club` — Today (absence notices spec *UI architecture*, Guardian row; #1421): one line per
// open notice of the member or a ward ("Jan Kowalski — Injury, 10.12 – 23.12"), each opening the notice, where the
// guardian ends it ("back from today"). `family=true` keeps the own and the wards' notices also for an administrator.
// Before its first read it checks `activities.attendance.declare` (the list's feature), so nobody sees a refused call
// (lesson `club-spot-widgets-hide-themselves-when-refused`); nothing renders while no notice is open.
import * as React from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { noticeDates, useMayDeclare } from '../../../components/club/AbsenceNoticesSection'
import { absenceNoticeHref, readAbsenceNoticeList } from '../../../components/club/absence-notice-client'

export default function ClubTodayAbsencesWidget() {
  const t = useT()
  const locale = useLocale()
  const mayDeclare = useMayDeclare()
  const query = useQuery({
    queryKey: ['activities-absence-notices', 'today'],
    enabled: mayDeclare === true,
    queryFn: () => readAbsenceNoticeList({ family: 'true', open: 'true', pageSize: '10' }),
  })
  const items = query.data?.items ?? []
  if (mayDeclare !== true || items.length === 0) return null
  return (
    <section
      aria-labelledby="club-today-absences-title"
      className="bg-card refresh:rounded-card flex flex-col gap-3 rounded-lg border p-4"
      data-testid="club-today-absences"
    >
      <h2 id="club-today-absences-title" className="refresh:text-xl refresh:font-extrabold text-lg font-semibold">
        {t('activities.absenceNotices.today.title')}
      </h2>
      <ul className="flex flex-col">
        {items.map((notice) => (
          <li key={notice.id} className="border-t first:border-t-0">
            <Link
              href={absenceNoticeHref(notice.id, '/club')}
              className="text-primary flex min-h-11 items-center py-2 underline"
              data-testid="club-today-absence"
            >
              {t('activities.absenceNotices.today.item', {
                name: notice.personName ?? '—',
                category: notice.category
                  ? t(`activities.absenceNotices.category.${notice.category}`)
                  : t('activities.absenceNotices.group.noCategory'),
                dates: noticeDates(notice, t, locale),
              })}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
