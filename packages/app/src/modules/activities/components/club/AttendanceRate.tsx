'use client'
// The shared pieces of the attendance statistics surfaces (E51, D-068; #1687, #1707): the period labels, a rate with
// its excused share ("82 %" · "10 % excused", "—" without a counted session) and the club-zone session time. Used by
// the coach's group page and the guardian's and member's card.
import * as React from 'react'
import { useLocale } from '@open-mercato/shared/lib/i18n/context'
import { useClubTimeZone } from '@vereino/ui'
import type { PeriodBlock, StatsPeriodKey } from '../../lib/attendance-stats'

export type Translate = (key: string, params?: Record<string, string | number>) => string

type Block = PeriodBlock

export function usePercent(): (value: number) => string {
  const locale = useLocale()
  return React.useMemo(() => {
    const format = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 })
    return (value: number) => format.format(value / 100)
  }, [locale])
}

export function useSessionTime(): (iso: string) => string {
  const locale = useLocale()
  const timeZone = useClubTimeZone() ?? undefined
  return React.useMemo(() => {
    const format = new Intl.DateTimeFormat(locale, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      timeZone,
    })
    return (iso: string) => format.format(new Date(iso))
  }, [locale, timeZone])
}

export const PERIOD_LABEL: Record<StatsPeriodKey, string> = {
  thisMonth: 'activities.attendanceStats.periods.thisMonth',
  lastMonth: 'activities.attendanceStats.periods.lastMonth',
  season: 'activities.attendanceStats.periods.season',
}

export const PERIODS: readonly StatsPeriodKey[] = ['thisMonth', 'lastMonth', 'season']

/** "82 %" with "10 % excused" (hidden when no excused absence), or "—" without a counted session. */
export function Rate({ block, t, testId }: { block: Block; t: Translate; testId: string }) {
  const percent = usePercent()
  if (block.ratePct === null) {
    return (
      <span className="text-muted-foreground" data-testid={testId}>
        —
      </span>
    )
  }
  return (
    <span className="flex flex-wrap items-baseline gap-x-2" data-testid={testId}>
      <span className="refresh:font-heading refresh:text-2xl refresh:font-extrabold font-semibold tabular-nums">
        {percent(block.ratePct)}
      </span>
      {block.excused > 0 && block.excusedPct !== null ? (
        <span className="text-muted-foreground text-sm tabular-nums">
          {t('activities.attendanceStats.excusedShare', { value: percent(block.excusedPct) })}
        </span>
      ) : null}
    </span>
  )
}
