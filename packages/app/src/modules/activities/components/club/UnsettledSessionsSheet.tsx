'use client'
// The unsettled sheet of the attendance statistics (E51, D-068; spec J-ST02, REQ-ST04; phase 2, #1706): the trainings
// of the caller's groups that ended and still wait for their attendance list, oldest first (at most 20, with the
// total), each opening the existing attendance page `/club/occurrences/[id]/attendance`. A bottom sheet on the phone.
import * as React from 'react'
import Link from 'next/link'
import { Sheet, SheetDescription, SheetHeader, SheetTitle } from '@open-mercato/ui/primitives/sheet'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { SheetContent } from '@/components/ui/dialog'
import type { UnsettledList } from '../../services/attendance-stats'
import { attendanceHref } from './club-client'
import { useSessionTime } from './GroupAttendanceStatsPage'

export function UnsettledSessionsSheet({
  open,
  onOpenChange,
  unsettled,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  unsettled: UnsettledList
}) {
  const t = useT()
  const time = useSessionTime()
  const more = unsettled.total - unsettled.items.length
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        className="max-h-dvh overflow-y-auto rounded-t-xl"
        closeLabel={t('activities.attendanceStats.sheet.close')}
        data-testid="attendance-stats-unsettled-sheet"
      >
        <SheetHeader>
          <SheetTitle>{t('activities.attendanceStats.sheet.title')}</SheetTitle>
          <SheetDescription>{t('activities.attendanceStats.sheet.description')}</SheetDescription>
        </SheetHeader>
        <ul className="flex flex-col px-4 pb-4" data-testid="attendance-stats-unsettled-sheet-list">
          {unsettled.items.map((item) => (
            <li key={item.occurrenceId} className="border-b last:border-b-0">
              <Link
                href={attendanceHref(item.occurrenceId)}
                className="hover:bg-accent focus-visible:focus-indicator flex min-h-11 flex-col justify-center rounded-md px-2 py-2 outline-none"
                data-testid="attendance-stats-unsettled-sheet-item"
              >
                <span className="text-sm font-medium">{time(item.startAt)}</span>
                <span className="text-muted-foreground text-sm">{item.groupName}</span>
              </Link>
            </li>
          ))}
        </ul>
        {more > 0 ? (
          <p className="text-muted-foreground px-4 pb-4 text-sm">
            {t('activities.attendanceStats.sheet.more', { count: more })}
          </p>
        ) : null}
      </SheetContent>
    </Sheet>
  )
}
