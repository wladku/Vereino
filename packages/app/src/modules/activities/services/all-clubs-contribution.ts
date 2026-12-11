// The `activities` part of "All clubs" (guardian account spec phase 3, DD-GA08, J-GA04; #1141): `account_links` calls it
// once per linked club, in that club's scope, as that club's own user (`account_links.allClubs.activities`, read with
// `hasRegistration`, registered in `di.ts`). Both answers come from the member calendar of `GET /api/activities/calendar`
// (`as=self` for the user's own sessions, `as=guardian` for the wards'), so they show exactly the sessions that club
// shows the user, with that club's scope contract: another family's child never appears.
// - calendar: each session of the window once, with the first names of the people it concerns and its page;
// - actions: the sessions of the next 14 days with a person who still has to answer (a `confirm` session, open, no
//   answer yet; a session an absence notice covers is answered, #1421), with the calendar page.
// Only for a user holding `people.self` in that club (the calendar route's feature). The calendar service imports
// command files, which nothing `di.ts` loads may reach (lesson `di-reaches-no-command-file`), so it is loaded on first
// use, as `foundation`'s `gate-entry.ts` loads the second-factor gate.
import { addCalendarDays, calendarDateInZone } from '@vereino/core'
import { scopeContract } from '@/modules/foundation'
import type { AllClubsContributor, AllClubsSubject } from '../../account_links/services/all-clubs'
import { awaitsDeclaration } from '../lib/absence-notices'
import type { CalendarEntry, CalendarResult } from './calendar'
import { attendanceSettings } from './directory'

/** The token `account_links` reads (`allClubsContributorToken('activities')`). */
export const ACTIVITIES_ALL_CLUBS_CONTRIBUTOR = 'account_links.allClubs.activities'

/** The days "to declare" looks ahead: the agenda's two weeks. */
const ACTION_DAYS = 14

type Window = { from: string; to: string }

/** The member calendar of the window: the user's own sessions and their wards', each session once. */
async function memberEntries(subject: AllClubsSubject, window: Window): Promise<CalendarResult | null> {
  if (!(await subject.holds(['people.self']))) return null
  const grants = await scopeContract.resolve(subject.ctx)
  const has = (kind: string) => grants.some((grant) => grant.kind === kind && (grant.ids?.length ?? 0) > 0)
  const perspectives = (['self', 'guardian'] as const).filter((as) => has(as === 'self' ? 'self' : 'guardian'))
  if (perspectives.length === 0) return null
  const { readCalendar } = await import('./calendar')
  const results = await Promise.all(
    perspectives.map((as) => readCalendar(subject.ctx, subject.scope, { ...window, as }, subject.now)),
  )
  const byId = new Map<string, CalendarEntry>()
  for (const entry of results.flatMap((result) => result.items)) {
    const known = byId.get(entry.occurrence.id)
    byId.set(entry.occurrence.id, known ? { ...known, persons: [...known.persons, ...entry.persons] } : entry)
  }
  return { ...results[0], items: [...byId.values()] }
}

/**
 * The person still has to answer: a `confirm` session open for declarations, with no answer of theirs yet — no
 * declaration or one back at "no answer". A session an absence notice covers holds its "no" and is never "to declare"
 * (absence notices spec REQ-AN11, `awaitsDeclaration`; #1421).
 */
function awaitsAnswer(entry: CalendarEntry): boolean {
  return (
    entry.declarationKind === 'confirm' &&
    entry.declarationsOpen &&
    entry.occurrence.status === 'planned' &&
    !entry.occurrence.deadlinePassed &&
    entry.persons.some(awaitsDeclaration)
  )
}

export function createActivitiesAllClubsContributor(): AllClubsContributor {
  return {
    async calendar(subject, window) {
      const result = await memberEntries(subject, window)
      if (!result) return []
      return result.items.map((entry) => ({
        occurrenceId: entry.occurrence.id,
        title: entry.occurrence.activityName || entry.occurrence.groupName || '—',
        startsAt: entry.occurrence.startAt,
        endsAt: entry.occurrence.endAt,
        timezone: result.timeZone,
        personFirstName:
          [...new Set(entry.persons.map((person) => person.firstName).filter(Boolean))].join(', ') || null,
        cancelled: entry.occurrence.status === 'cancelled',
        path: `/club/occurrences/${entry.occurrence.id}`,
      }))
    },
    async actions(subject) {
      const { timeZone } = await attendanceSettings(subject.ctx.container, subject.scope)
      const from = calendarDateInZone(subject.now, timeZone)
      const result = await memberEntries(subject, { from, to: addCalendarDays(from, ACTION_DAYS - 1) })
      const count = result ? result.items.filter(awaitsAnswer).length : 0
      return count > 0
        ? [{ kind: 'attendance_undeclared', count, detail: null, dueDate: null, path: '/club/calendar' }]
        : []
    },
  }
}
