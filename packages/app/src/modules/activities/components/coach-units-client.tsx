'use client'
// Client pieces the coach units report shares between the admin page (README B-16) and the phone's "My units" (#96):
// the response types of `GET /api/activities/reports/coach-units`, its URL, the amount in the club currency, and the
// "n sessions" disclosure — a native `<details>`, so it opens with the keyboard and needs no state.
import * as React from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'

export type CoachUnitsSessionRole = 'unit' | 'handed_over' | 'taken_over' | 'match' | 'trip'

export type CoachUnitsSession = {
  id: string
  date: string
  type: string
  isAway: boolean
  role: CoachUnitsSessionRole
  activityName: string | null
  groupName: string | null
}

export type CoachUnitsRow = {
  personId: string
  coachName: string | null
  planned: number
  handedOver: number
  takenOver: number
  balance: number
  matches: number
  trips: number
  minutesLed: number
  minutesTakenOver: number
  sessions: CoachUnitsSession[]
  amount?: number | null
  contractState?: 'ok' | 'no_contract' | 'incomplete'
}

export type CoachUnitsReportData = {
  month: string
  from: string
  to: string
  perspective: 'staff' | 'own'
  model: 'units_per_contract' | 'fixed_base_adjusted'
  currency: string
  withAmounts: boolean
  items: CoachUnitsRow[]
  unsettledCount: number
}

type Translate = (key: string, params?: Record<string, string | number>) => string

export function coachUnitsUrl(query: { month: string; sectionId?: string; mine?: boolean; format?: 'csv' }): string {
  const params = new URLSearchParams({ month: query.month })
  if (query.sectionId) params.set('sectionId', query.sectionId)
  if (query.mine) params.set('mine', '1')
  if (query.format) params.set('format', query.format)
  return `/api/activities/reports/coach-units?${params.toString()}`
}

/** Minutes as hours with one decimal in the user's locale ("22.5", "22,5"). */
export function formatHours(minutes: number, locale: string): string {
  return new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(minutes / 60)
}

/** The `?month=YYYY-MM` a link opens the report on (the monthly coach summary's notice, #1583), else null. */
export function monthFromSearch(search: string): string | null {
  const month = new URLSearchParams(search).get('month')
  return month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : null
}

/**
 * The report's month, kept in `?month=YYYY-MM` (#1606): the URL's month wins whenever the URL changes — a summary
 * notice opened while the report already shows another month switches it — and a month chosen on the page is written
 * back to the URL, so the address always names the month on screen. Without a month in the URL, `fallback`.
 */
export function useReportMonth(fallback: string): [string, (next: string) => void] {
  const search = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()
  const query = search.toString()
  const fromUrl = monthFromSearch(query)
  const [state, setState] = React.useState(() => ({ month: fromUrl ?? fallback, url: fromUrl }))
  // A changed URL month replaces the shown one while rendering (React's "adjust state on a prop change"), not in an
  // effect, so no render shows the old month.
  let month = state.month
  if (fromUrl !== state.url) {
    month = fromUrl ?? state.month
    setState({ month, url: fromUrl })
  }
  const changeMonth = React.useCallback(
    (next: string) => {
      setState((current) => ({ ...current, month: next }))
      const params = new URLSearchParams(query)
      params.set('month', next)
      router.replace(`${pathname}?${params.toString()}`, { scroll: false })
    },
    [query, router, pathname],
  )
  return [month, changeMonth]
}

/** Grosz in the club currency, in the user's locale. */
export function formatAmount(grosz: number, currency: string, locale: string): string {
  return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(grosz / 100)
}

/** `YYYY-MM-DD` as a short local date ("Mon, 3 Nov"), read as a calendar day (no time-zone shift). */
function formatDay(date: string, locale: string): string {
  const [year, month, day] = date.split('-').map(Number)
  return new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
    new Date(Date.UTC(year, month - 1, day)),
  )
}

/**
 * "n sessions" that opens into the sessions behind the row, each with why it counts. With `sessionHref` (the phone's
 * "My units", mockup M-24; #1874) each session is a link whose accessible name is the row's own text.
 */
export function CoachUnitsSessions({
  row,
  t,
  locale,
  sessionHref,
}: {
  row: CoachUnitsRow
  t: Translate
  locale: string
  sessionHref?: (sessionId: string) => string
}) {
  if (row.sessions.length === 0) return <span className="text-muted-foreground">—</span>
  return (
    <details className="group" data-testid="coach-units-sessions">
      <summary className="text-primary min-h-11 cursor-pointer py-2 underline-offset-2 hover:underline">
        {t('activities.reports.coachUnits.sessionsCount', { count: row.sessions.length })}
      </summary>
      <ul className="flex flex-col gap-1 py-1 text-sm">
        {row.sessions.map((session) => {
          const text = (
            <>
              <span className="tabular-nums">{formatDay(session.date, locale)}</span>
              <span>{session.activityName ?? session.groupName ?? '—'}</span>
              <span className="text-muted-foreground">
                {t(`activities.reports.coachUnits.roles.${session.role}`)}
                {session.isAway && session.role !== 'trip' && session.role !== 'handed_over'
                  ? ` · ${t('activities.reports.coachUnits.roles.trip')}`
                  : ''}
              </span>
            </>
          )
          return (
            <li key={`${session.id}:${session.role}`}>
              {sessionHref ? (
                <Link
                  href={sessionHref(session.id)}
                  className="flex min-h-11 flex-wrap items-center gap-x-2 underline-offset-2 hover:underline"
                  data-testid="coach-units-session-link"
                >
                  {text}
                </Link>
              ) : (
                <span className="flex flex-wrap gap-x-2">{text}</span>
              )}
            </li>
          )
        })}
      </ul>
    </details>
  )
}
