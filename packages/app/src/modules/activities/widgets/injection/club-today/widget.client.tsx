'use client'
// The calendar and attendance tiles of `/club` — Today (club spec `/club` wireframe and *Behavior*; README M-02; REQ-006,
// REQ-007; #32, E06-S16 #98): the sessions of today and tomorrow for every ward (or the member's own), each a card with
// a link to its session page — time, activity, group, section and place — and, per concerned person, the declaration
// status with the buttons the session's kind offers ("Report absence" for an absence-only kind, "Attending / Not
// attending" for a confirm kind), so a declaration takes two taps; the badges "declarations closed" and "cancelled:
// {reason}"; and — for a guardian — the wards' declarations waiting for a decision in the next two weeks, with their
// date and time. Each person with nothing today or tomorrow gets their next session (date, time, place; #1901), or one
// sentence says nothing is planned in the two weeks read; a failed read offers "Try again". The
// attendance tile renders only when something waits (no empty placeholders). The header's acting context (E06-S19 #101)
// narrows both to one ward or the member's own sessions. A person who coaches also gets "My sessions today and
// tomorrow" (E06-S15 #97): each session leads to its page as the coach, with an "Attendance list" button and a "Needs a
// coach" marker. The coach tile is added to the member tiles, so a coach who is also a guardian sees both; acting as a
// coach (the header switcher) leaves it alone. The coach tile also offers "New event" (#140). E06-S13 (#95): the coach
// tile opens with an "Unsettled session" alert for each session of the last two weeks that ended 24 hours ago or more
// and is still not closed, linking to its attendance list. E10-S08 (#273, REQ-A10, M-02): in the staff context a
// section coordinator gets the tile "Section sessions" with the counts Needing a coach, Needs a new time and Unsettled
// (the panel's sessions views, `pageSize=1`), each opening the section calendar in that view; the coach tile stays only
// for a person who also coaches. E20-S14 (#493, R01.5, README M-02): the widget renders two tiles straight into Today's
// grid, in the mockup's order — Calendar (the member's sessions and, for a person who coaches, "My sessions today and
// tomorrow" as its second part) and Attendance (the section counts of a coordinator, the coach's unsettled sessions and
// the guardian's waiting decisions, or "Nothing waits for you") — so with the Messages tile Today never holds more than
// three tiles. Sessions are rows separated by a line, not cards inside the card. #1581 (coach substitutions spec UI row
// "Today tile"): the Attendance tile lists the cover requests offered to a coach (and their own and accepted ones) and,
// for a coordinator or an administrator, those waiting for confirmation; the reads run only after a feature check.
// Attendance statistics phase 2 (#1706, REQ-ST04): for a person who coaches, the Attendance tile also holds the Start
// card "Attendance in my groups" (`AttendanceStatsTodayPart`), so the card adds no fourth tile. #1803: a staff user who
// leads no group (a club administrator without a coach or coordinator grant) reads, under the empty calendar part, that
// it shows only their own sessions, with a link to the club's sessions in the panel.
import * as React from 'react'
import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { cn } from '@open-mercato/shared/lib/utils'
import { surfaceRecordConflict } from '@open-mercato/ui/backend/conflicts'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { Alert } from '@open-mercato/ui/primitives/alert'
import { Button } from '@open-mercato/ui/primitives/button'
import { ButtonGroup } from '@open-mercato/ui/primitives/button-group'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import type { InjectionWidgetComponentProps } from '@open-mercato/shared/modules/widgets/injection'
import { SessionCardFacts } from '../../../components/club/SessionCardFacts'
import { WardMarkerCircle, WardMarkers } from '../../../components/club/WardMarker'
import { AttendanceStatsTodayPart } from '../../../components/club/AttendanceStatsTodayPart'
import { addCalendarDays, calendarDateInZone } from '@vereino/core'
import {
  badgeVariant,
  DecisionCard,
  formatClockTime,
  formatTimeRange,
  memberSideScope,
  type MemberCalendarScope,
  MemberSkeleton,
  StatusTag,
  useMemberContext,
  useStyleRefresh,
} from '@vereino/ui'
import {
  declarationButtons,
  savedDeclarationKey,
  sessionMoment,
  splitTodaySessions,
  todayEntryNotice,
  weekdayAndTime,
} from '../../../lib/club-today'
import {
  CALENDAR_QUERY_KEY,
  CLUB_CALENDAR_HREF,
  SESSION_QUERY_KEY,
  attendanceHref,
  declarationChoices,
  declarationLabel,
  declarationState,
  declareAttendance,
  deadlineNotes,
  errorText,
  newEventHref,
  sessionHref,
  summaryLine,
  useMemberCalendar,
  useSectionCount,
  type CalendarEntry,
  type CalendarPerson,
  type DeclaredValue,
  type MemberPerspective,
} from '../../../components/club/club-client'
import { CoverRequestsToday } from '../../../components/club/CoverRequestsToday'
import { NoGroupNotice } from '../../../components/club/NoGroupNotice'
import { useTodayCoverRequests } from '../../../components/club/cover-client'
import { needsCoach } from '../../../lib/activities-rules'
import { sessionGroupLine, sessionTitle } from '../../../lib/session-title'
import { formatDeadline } from '../../../lib/confirm-by'
import { declarationDecision } from '../../../lib/declaration-decision'
import { coachesAGroup, staffWithoutGroup } from '../../../lib/member-session'
import { unsettledEntries } from '../../../lib/substitutions'
import {
  SECTION_COUNT_VIEWS,
  sectionCalendarHref,
  sectionCountHref,
  type SectionListView,
} from '../../../lib/coordinator-sessions'

/** The slice of `people`'s member profile the Today page passes as the spot context. */
export type ClubTodayContext = {
  profile?: {
    person?: { id: string }
    wards?: { personId: string; firstName: string; lastName: string }[]
    contexts?: string[]
    isParticipant?: boolean
    club?: { timezone?: string }
  }
}

const TILE_CLASS = 'bg-card refresh:rounded-card flex h-full flex-col gap-3 rounded-lg border p-4'
/** A tile's heading: Manrope in the new look (#2163). */
const TILE_HEADING_CLASS = 'refresh:text-xl refresh:font-extrabold font-semibold'
/** A session row inside a tile: a line under it, none under the last one (no card inside the card). */
const ROW_CLASS = 'flex flex-col gap-2 border-b py-3 first:pt-0 last:border-b-0 last:pb-0'
const LINK_CLASS =
  'hover:bg-accent focus-visible:focus-indicator flex min-h-11 flex-col rounded-md px-2 py-1 outline-none'
/**
 * The hero of the new look (guardian-today mockup, J-VS01; #2163): the next session's link in the club colour, its
 * text in the computed foreground (black or white by contrast, DD-VS04). Only `refresh:` classes, so the old look keeps
 * the plain row.
 */
const HERO_LINK_CLASS = `${LINK_CLASS} refresh:bg-club-accent refresh:text-club-accent-foreground refresh:hover:bg-club-accent refresh:rounded-card refresh:gap-1 refresh:p-4`
/** Muted text of a row, in the club colour's foreground inside the hero. */
const mutedClass = (hero: boolean) =>
  hero ? 'text-muted-foreground refresh:text-club-accent-foreground' : 'text-muted-foreground'
const PENDING_WINDOW_DAYS = 13
/** How far back the coach tile looks for unsettled sessions (the same two weeks the pending decisions cover). */
const UNSETTLED_WINDOW_DAYS = 13

/**
 * The row's title, after the wards' names for a guardian ("Jaś, Ola · Training"). In the new look the names move into
 * child markers (REQ-VS04, AC-VS04): each ward's initial on its colour beside the name.
 */
function EntryLine({
  entry,
  guardian,
  wardIds,
  hero = false,
}: {
  entry: CalendarEntry
  guardian: boolean
  wardIds: readonly string[]
  hero?: boolean
}) {
  const names = guardian ? entry.persons.map((person) => person.firstName).join(', ') : ''
  const title = entry.occurrence.activityName ?? entry.occurrence.groupName ?? ''
  return (
    <>
      <span
        className={
          hero
            ? 'refresh:font-heading refresh:text-2xl refresh:leading-tight refresh:font-extrabold text-sm'
            : 'refresh:font-semibold text-sm'
        }
      >
        {names ? <span className="refresh:hidden">{`${names} · `}</span> : null}
        {title}
      </span>
      {guardian ? (
        <span className="refresh:flex refresh:py-1 hidden">
          <WardMarkers wardIds={wardIds} persons={entry.persons} />
        </span>
      ) : null}
    </>
  )
}

/** "Today" / "Tomorrow", the gathering time (DD-43) and the time range of a session row. */
function SessionWhen({
  entry,
  today,
  timeZone,
  hero = false,
}: {
  entry: CalendarEntry
  today: string
  timeZone: string
  hero?: boolean
}) {
  const t = useT()
  const locale = useLocale()
  const { occurrence } = entry
  return (
    <span className={hero ? 'refresh:text-lg refresh:font-bold text-sm font-medium' : 'text-sm font-medium'}>
      {occurrence.occurrenceDate === today ? t('activities.club.today.today') : t('activities.club.today.tomorrow')}{' '}
      {occurrence.gatheringAt ? (
        <span data-testid="club-today-gathering">
          {t('activities.gathering.at', {
            time: formatClockTime(new Date(occurrence.gatheringAt), locale, timeZone),
          })}
          {' · '}
        </span>
      ) : null}
      {formatTimeRange(new Date(occurrence.startAt), new Date(occurrence.endAt), locale, timeZone)}
    </span>
  )
}

/**
 * "Next session" (#1901): for each person with nothing today or tomorrow, their next session in the two weeks the tile
 * read — date and time, the ward's name for a guardian, the activity, group and place — linking to its session page.
 * Renders nothing when there is none (the tile's sentence then says so).
 */
function NextSessions({
  entries,
  guardian,
  wardIds,
  scope,
  timeZone,
  hero = false,
}: {
  entries: CalendarEntry[]
  guardian: boolean
  wardIds: readonly string[]
  scope: MemberCalendarScope
  timeZone: string
  /** Nothing today or tomorrow: the first next session is the page's hero (new look). */
  hero?: boolean
}) {
  const t = useT()
  const locale = useLocale()
  if (entries.length === 0) return null
  return (
    <section aria-labelledby="club-today-next-title" className="flex flex-col gap-1" data-testid="club-today-next">
      <h3 id="club-today-next-title" className="text-sm font-medium">
        {t('activities.club.today.nextSession')}
      </h3>
      <ul className="flex flex-col">
        {entries.map((entry, index) => {
          const { occurrence } = entry
          const isHero = hero && index === 0
          // #1907: the group only when the title does not name it; this row has no SessionCardFacts, so the section stays.
          const groupLine = [sessionGroupLine(occurrence.activityName, occurrence.groupName), occurrence.sectionName]
            .filter(Boolean)
            .join(' · ')
          const day = weekdayAndTime(new Date(occurrence.startAt), locale, timeZone, true).day
          return (
            <li key={occurrence.id} className={ROW_CLASS} data-occurrence-id={occurrence.id}>
              <Link
                href={sessionHref(occurrence.id, scope.as, scope.personId)}
                className={isHero ? HERO_LINK_CLASS : LINK_CLASS}
                data-testid="club-today-next-session"
              >
                <span
                  className={isHero ? 'refresh:text-lg refresh:font-bold text-sm font-medium' : 'text-sm font-medium'}
                >
                  {day}
                  {', '}
                  {formatTimeRange(new Date(occurrence.startAt), new Date(occurrence.endAt), locale, timeZone)}
                </span>
                <EntryLine entry={entry} guardian={guardian} wardIds={wardIds} hero={isHero} />
                {groupLine ? <span className={`${mutedClass(isHero)} text-xs`}>{groupLine}</span> : null}
                {occurrence.placeName ? (
                  <span className={`${mutedClass(isHero)} text-xs`} data-testid="club-today-next-place">
                    {occurrence.placeName}
                  </span>
                ) : null}
              </Link>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

/** "Unsettled session: Training, Tue, Nov 3, 17:00 — mark attendance and close it." with its attendance list. */
function UnsettledAlerts({ entries, timeZone }: { entries: CalendarEntry[]; timeZone: string }) {
  const t = useT()
  const locale = useLocale()
  if (entries.length === 0) return null
  return (
    <ul className="flex flex-col gap-2" data-testid="club-today-unsettled">
      {entries.map((entry) => (
        <li key={entry.occurrence.id}>
          <Alert style="light" status="warning" data-testid="club-today-unsettled-session">
            <div className="flex flex-col gap-2">
              <p className="text-sm">
                <span className="font-semibold">{t('activities.substitutions.unsettled.title')}</span>{' '}
                {t('activities.substitutions.unsettled.text', {
                  session: [
                    entry.occurrence.activityName ?? entry.occurrence.groupName ?? '',
                    sessionMoment(new Date(entry.occurrence.startAt), locale, timeZone),
                  ]
                    .filter(Boolean)
                    .join(', '),
                })}
              </p>
              <Button asChild size="sm" variant="outline" className="min-h-11 self-start">
                <Link href={attendanceHref(entry.occurrence.id)}>{t('activities.club.session.attendanceList')}</Link>
              </Button>
            </div>
          </Alert>
        </li>
      ))}
    </ul>
  )
}

/** The coach's sessions of today and tomorrow (E06-S15 #97): the session page as the coach and its attendance list. */
function CoachSessions({
  entries,
  loading,
  failed,
  onRetry,
  today,
  timeZone,
  offersNewEvent,
}: {
  entries: CalendarEntry[]
  loading: boolean
  failed: boolean
  onRetry: () => void
  today: string
  timeZone: string
  /** The person coaches a group: the coach's "New event" creates an event for an own group only (E20-S10, #489). */
  offersNewEvent: boolean
}) {
  const t = useT()
  let body: React.ReactNode
  if (loading) body = <MemberSkeleton shape="rows" count={2} label={t('activities.club.today.loading')} />
  else if (failed) {
    body = (
      <div className="flex flex-col items-start gap-2">
        <p className="text-muted-foreground text-sm">{t('activities.club.errors.calendar')}</p>
        <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={onRetry}>
          {t('activities.club.actions.retry')}
        </Button>
      </div>
    )
  } else if (entries.length === 0)
    body = <p className="text-muted-foreground text-sm">{t('activities.club.today.coachEmpty')}</p>
  else {
    body = (
      <ul className="flex flex-col">
        {entries.map((entry, index) => {
          // New app style (coach-today mockup, #2164): the first session is the hero in the club colour with the
          // declared counts the read already carries; the rest follow under "Later". Only `refresh:` classes and
          // elements hidden outside `html.vr`, so the old look keeps the plain rows.
          const hero = index === 0
          return (
            <li key={entry.occurrence.id} className={ROW_CLASS} data-testid="club-today-coach-session">
              {index === 1 ? (
                <span
                  className="text-muted-foreground refresh:block hidden px-2 text-sm font-semibold"
                  data-testid="club-today-coach-later"
                >
                  {t('activities.club.today.later')}
                </span>
              ) : null}
              <Link href={sessionHref(entry.occurrence.id, 'coach')} className={hero ? HERO_LINK_CLASS : LINK_CLASS}>
                <SessionWhen entry={entry} today={today} timeZone={timeZone} hero={hero} />
                <span
                  className={
                    hero
                      ? 'refresh:font-heading refresh:text-2xl refresh:leading-tight refresh:font-extrabold text-sm'
                      : 'refresh:font-semibold text-sm'
                  }
                >
                  {sessionTitle(entry.occurrence.activityName, entry.occurrence.groupName)}
                </span>
                {entry.occurrence.placeName ? (
                  <span className={`${mutedClass(hero)} text-xs`}>{entry.occurrence.placeName}</span>
                ) : null}
                {hero && entry.summary && entry.occurrence.status !== 'cancelled' ? (
                  <span
                    className="refresh:block refresh:text-club-accent-foreground hidden pt-1 text-base font-bold"
                    data-testid="club-today-coach-counts"
                  >
                    {summaryLine(t, entry.summary)}
                  </span>
                ) : null}
              </Link>
              <SessionCardFacts
                occurrence={entry.occurrence}
                sectionIds={entries.map((item) => item.occurrence.sectionId)}
              />
              <div className="flex flex-wrap items-center gap-2 px-2">
                {entry.occurrence.status === 'cancelled' ? (
                  <StatusTag status="canceled">{t('activities.occurrences.status.cancelled')}</StatusTag>
                ) : null}
                {needsCoach(entry.occurrence) ? (
                  <span data-testid="club-today-needs-coach">
                    <StatusTag status="neutral">{t('activities.club.session.needsCoach')}</StatusTag>
                  </span>
                ) : null}
                {entry.occurrence.status !== 'cancelled' ? (
                  <Button asChild size="sm" variant="outline" className="min-h-11">
                    <Link href={attendanceHref(entry.occurrence.id)} data-testid="club-today-attendance-list">
                      {t('activities.club.session.attendanceList')}
                    </Link>
                  </Button>
                ) : null}
              </div>
            </li>
          )
        })}
      </ul>
    )
  }
  return (
    <div className="flex flex-col gap-2" data-testid="club-tile-coach">
      <h3 className="refresh:text-base refresh:font-heading refresh:font-extrabold text-sm font-semibold">
        {t('activities.club.today.coachSessions')}
      </h3>
      {body}
      {offersNewEvent ? (
        <Button asChild size="sm" variant="outline" className="min-h-11 self-start">
          <Link href={newEventHref()} data-testid="club-today-new-event">
            {t('activities.club.event.new')}
          </Link>
        </Button>
      ) : null}
    </div>
  )
}

/**
 * One count of the section tile: "Needing a coach (2)". A count above zero links to the section calendar in that view
 * (#1945: the same list read, so the number and the list agree); zero, a count still loading or a failed read stay
 * plain text, so the coordinator never taps into an empty list.
 */
function SectionCount({ view, today }: { view: SectionListView; today: string }) {
  const t = useT()
  const count = useSectionCount(view, today, true)
  const label = t(`activities.club.section.view.${view}`)
  const href = sectionCountHref(view, count.data)
  let value: React.ReactNode
  if (count.data !== undefined) value = count.data
  else if (count.isError) value = null
  else value = <span className="bg-muted inline-block h-5 w-6 animate-pulse rounded" aria-hidden="true" />
  const content = (
    <>
      <span className="text-sm">{label}</span>
      <span className="flex items-center gap-1">
        <span
          className={cn('text-lg font-semibold tabular-nums', href && 'text-primary')}
          data-testid="club-today-section-count-value"
        >
          {value}
        </span>
        {href ? (
          <>
            <span className="sr-only">{t('activities.club.section.countLinkHint')}</span>
            <ChevronRight className="text-primary size-4" aria-hidden="true" />
          </>
        ) : null}
      </span>
    </>
  )
  const rowClass = 'flex min-h-11 flex-1 flex-row items-center justify-between gap-2 rounded-md px-2 py-1'
  return (
    <li className="flex items-center gap-2" data-testid="club-today-section-count" data-view={view}>
      {href ? (
        <Link
          href={href}
          className={`hover:bg-accent focus-visible:focus-indicator outline-none ${rowClass}`}
          data-testid="club-today-section-count-link"
        >
          {content}
        </Link>
      ) : (
        <div className={rowClass} aria-busy={count.data === undefined && !count.isError ? true : undefined}>
          {content}
        </div>
      )}
      {count.isError ? (
        <Button type="button" variant="outline" size="sm" className="min-h-11" onClick={() => void count.refetch()}>
          {t('activities.club.actions.retry')}
        </Button>
      ) : null}
    </li>
  )
}

/** The section coordinator's counts (M-02, #273): the sessions that need their action, part of the Attendance tile. */
function SectionCounts({ today }: { today: string }) {
  const t = useT()
  return (
    <div className="flex flex-col gap-2" data-testid="club-tile-section">
      <h3 className="text-sm font-semibold">{t('activities.club.section.tileTitle')}</h3>
      <ul className="flex flex-col gap-1">
        {SECTION_COUNT_VIEWS.map((view) => (
          <SectionCount key={view} view={view} today={today} />
        ))}
      </ul>
      <Link
        href={sectionCalendarHref('all')}
        className="text-primary inline-flex min-h-11 items-center text-sm underline"
      >
        {t('activities.club.section.openCalendar')}
      </Link>
    </div>
  )
}

function PersonDeclaration({
  entry,
  person,
  as,
  named,
  wardIds,
  busy,
  onDeclare,
}: {
  entry: CalendarEntry
  person: CalendarPerson
  as: Exclude<MemberPerspective, 'coordinator'>
  named: boolean
  /** The guardian's wards in profile order: the child markers' colours (REQ-VS04). */
  wardIds: readonly string[]
  busy: boolean
  onDeclare: (person: CalendarPerson, declared: DeclaredValue) => void
}) {
  const t = useT()
  const refresh = useStyleRefresh()
  const buttons = declarationButtons(entry, person, as)
  const state = declarationState(entry.declarationKind, person.declaration)
  // New app style (AC-VS03, #2163): the viewer's waiting answer is the yellow decision card, an answer given the white
  // card with its status band; the same buttons sit inside. With the switch off the row stays as it was.
  const decision = refresh
    ? declarationDecision({
        kind: entry.declarationKind,
        sessionStatus: entry.occurrence.status,
        declaration: person.declaration,
        canAnswer: buttons === 'enabled',
        guardianDecides: as === 'guardian' && entry.declarationsOpen,
      })
    : null
  const name = named ? (
    <span className="refresh:flex refresh:items-center refresh:gap-2 text-sm font-medium">
      {as === 'guardian' ? (
        <WardMarkerCircle wardIds={wardIds} personId={person.personId} name={person.firstName} />
      ) : null}
      <span>{person.firstName}</span>
    </span>
  ) : null
  const tag = (
    <span data-testid="club-today-declaration">
      <StatusTag status={badgeVariant(state.tone)}>
        {declarationLabel(t, entry.declarationKind, person.declaration)}
      </StatusTag>
    </span>
  )
  const body = (
    <>
      {person.guardianOnly ? (
        <p className="text-muted-foreground text-sm">{t('activities.club.session.guardianOnly')}</p>
      ) : null}
      {as === 'self' && person.needsGuardianConfirmation && buttons === 'enabled' ? (
        <p className="text-muted-foreground text-sm">{t('activities.club.session.needsGuardian')}</p>
      ) : null}
      {buttons !== 'hidden' ? (
        <ButtonGroup aria-label={t('activities.club.today.declareFor', { name: person.firstName })}>
          {declarationChoices(entry.declarationKind, person.declaration).map((choice) => {
            const current =
              person.declaration?.declarationStatus === 'final' && person.declaration.declared === choice.declared
            return (
              <Button
                key={choice.declared}
                type="button"
                variant={current ? 'default' : 'outline'}
                className="refresh:h-auto refresh:min-h-12 refresh:whitespace-normal min-h-11"
                disabled={buttons === 'disabled' || busy}
                aria-pressed={current}
                data-declared={choice.declared}
                onClick={() => {
                  // The chosen answer stays readable at full contrast; tapping it again sends nothing.
                  if (!current) onDeclare(person, choice.declared)
                }}
              >
                {t(`activities.club.actions.${choice.key}`)}
                {named ? <span className="sr-only"> — {person.firstName}</span> : null}
              </Button>
            )
          })}
        </ButtonGroup>
      ) : null}
    </>
  )
  if (decision) {
    return (
      <div
        className="px-2"
        data-testid="club-today-person"
        data-person-id={person.personId}
        data-decision={decision.state}
      >
        <DecisionCard
          id={`club-today-person-${entry.occurrence.id}-${person.personId}`}
          title={name ?? entry.occurrence.activityName ?? entry.occurrence.groupName ?? ''}
          description={tag}
          outcome={
            decision.state === 'decided'
              ? { kind: decision.kind, label: declarationLabel(t, entry.declarationKind, person.declaration) }
              : null
          }
        >
          <div className="col-span-full flex flex-col gap-2">{body}</div>
        </DecisionCard>
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-2 px-2" data-testid="club-today-person" data-person-id={person.personId}>
      <div className="flex flex-wrap items-center gap-2">
        {name}
        {tag}
      </div>
      {body}
    </div>
  )
}

export default function ClubTodayTilesWidget({
  context,
}: InjectionWidgetComponentProps<ClubTodayContext, Record<string, unknown>>) {
  const t = useT()
  const locale = useLocale()
  const queryClient = useQueryClient()
  const timeZone = context.profile?.club?.timezone ?? 'Europe/Warsaw'
  const person = context.profile?.person
  const profile = person
    ? {
        person,
        wards: context.profile?.wards ?? [],
        contexts: context.profile?.contexts ?? [],
        isParticipant: context.profile?.isParticipant ?? false,
      }
    : null
  const [selection] = useMemberContext(profile)
  const wardIds = (context.profile?.wards ?? []).map((ward) => ward.personId)
  // In the staff context the member tiles step aside; otherwise the coach tile is added to them.
  const actingAsMember = selection.role === 'member'
  // In the staff context a coordinator gets the section tile (#273); the coach tile stays for a person who coaches, and
  // for anyone else acting in the staff context (spec N, staff scopes).
  const coordinates = !actingAsMember && (profile?.contexts.includes('coordinator') ?? false)
  const coaches = (profile?.contexts.includes('coach') ?? false) || (!actingAsMember && !coordinates)
  const scope = profile ? memberSideScope(profile, selection) : { as: 'self' as const, personId: null }
  const guardian = scope.as === 'guardian'
  const today = calendarDateInZone(new Date(), timeZone)
  const tomorrow = addCalendarDays(today, 1)
  const query = useMemberCalendar(
    actingAsMember
      ? { as: scope.as, from: today, to: addCalendarDays(today, PENDING_WINDOW_DAYS), personId: scope.personId }
      : null,
  )
  const coachQuery = useMemberCalendar(coaches ? { as: 'coach', from: today, to: tomorrow } : null)
  const pastCoachQuery = useMemberCalendar(
    coaches ? { as: 'coach', from: addCalendarDays(today, -UNSETTLED_WINDOW_DAYS), to: today } : null,
  )
  // #1581: the cover requests offered to the coach, their own and those a coordinator confirms.
  const cover = useTodayCoverRequests(profile?.contexts ?? [])
  const [busy, setBusy] = React.useState(false)
  const [announcement, setAnnouncement] = React.useState('')
  const entries = query.data?.items ?? []
  const { soon, next } = splitTodaySessions(entries, today, tomorrow)
  const pending = guardian
    ? entries.flatMap((entry) =>
        entry.declarationsOpen
          ? entry.persons
              .filter((person) => person.declaration?.declarationStatus === 'pending_guardian')
              .map((person) => ({ entry, person }))
          : [],
      )
    : []

  const declare = async (entry: CalendarEntry, target: CalendarPerson, declared: DeclaredValue) => {
    setBusy(true)
    try {
      await declareAttendance(
        { occurrenceId: entry.occurrence.id, personId: target.personId, declared },
        t('activities.club.errors.declare'),
        target.declaration?.updatedAt ?? null,
      )
      const success = t(
        scope.as === 'self' && target.needsGuardianConfirmation
          ? 'activities.club.flash.savedPendingGuardian'
          : savedDeclarationKey(declared),
        { name: target.firstName },
      )
      setAnnouncement(success)
      flash(success, 'success')
    } catch (error: unknown) {
      // A change made meanwhile (another guardian, the ward) shows the shared conflict bar; the tile then refreshes.
      if (!surfaceRecordConflict(error, t)) flash(errorText(error, t('activities.club.errors.declare')), 'error')
    } finally {
      setBusy(false)
      await queryClient.invalidateQueries({ queryKey: [CALENDAR_QUERY_KEY] })
      await queryClient.invalidateQueries({ queryKey: [SESSION_QUERY_KEY] })
    }
  }

  let calendarBody: React.ReactNode
  if (!query.data && query.isFetching) {
    calendarBody = (
      <MemberSkeleton
        shape="rows"
        count={2}
        label={t('activities.club.today.loading')}
        data-testid="club-today-loading"
      />
    )
  } else if (!query.data) {
    calendarBody = (
      <div className="flex flex-col items-start gap-2" data-testid="club-today-error">
        <p className="text-sm">{t('activities.club.errors.calendar')}</p>
        <Button type="button" variant="outline" className="min-h-11" onClick={() => void query.refetch()}>
          {t('activities.club.actions.retry')}
        </Button>
      </div>
    )
  } else if (soon.length === 0) {
    calendarBody = (
      <>
        {/* #1901: with nothing in the two weeks the tile reads, one sentence says so instead of only "today or tomorrow". */}
        <p className="text-muted-foreground text-sm" data-testid="club-today-empty">
          {next.length > 0 ? t('activities.club.today.empty') : t('activities.club.today.nothingPlanned')}
        </p>
        <NextSessions entries={next} guardian={guardian} wardIds={wardIds} scope={scope} timeZone={timeZone} hero />
        {/* #1803: a staff user who leads no group reads only their own sessions here, not the club's. */}
        {staffWithoutGroup(profile?.contexts ?? []) ? <NoGroupNotice testId="club-today-no-group" muted /> : null}
      </>
    )
  } else {
    calendarBody = (
      <>
        <ul className="flex flex-col">
          {soon.map((entry, index) => {
            const { occurrence } = entry
            // The first session of today or tomorrow is the hero of the new look (J-VS01).
            const hero = index === 0
            const notice = todayEntryNotice(entry)
            const named = guardian || entry.persons.length > 1
            // #1907: the group only when the title does not name it; the section stays with its dot in SessionCardFacts.
            const groupLine = sessionGroupLine(occurrence.activityName, occurrence.groupName)
            return (
              <li
                key={occurrence.id}
                className={ROW_CLASS}
                data-testid="club-today-card"
                data-occurrence-id={occurrence.id}
              >
                <Link
                  href={sessionHref(occurrence.id, scope.as, scope.personId)}
                  className={hero ? HERO_LINK_CLASS : LINK_CLASS}
                  data-testid="club-today-session"
                >
                  <SessionWhen entry={entry} today={today} timeZone={timeZone} hero={hero} />
                  <EntryLine entry={entry} guardian={guardian} wardIds={wardIds} hero={hero} />
                  {groupLine ? <span className={`${mutedClass(hero)} text-xs`}>{groupLine}</span> : null}
                  {occurrence.placeName ? (
                    <span className={`${mutedClass(hero)} text-xs`}>{occurrence.placeName}</span>
                  ) : null}
                </Link>
                {/* REQ-A13 (M-02): the type, the section's dot, the map of an away venue, the substitute. */}
                <SessionCardFacts occurrence={occurrence} sectionIds={soon.map((item) => item.occurrence.sectionId)} />
                {/* REQ-A07 (M-02): "Confirm by …", then "Deadline passed …" with the hint to write to the coach. */}
                {deadlineNotes(entry, scope.as, t, (at) => formatDeadline(at, locale, timeZone)).map((note) => (
                  <p
                    key={note.id}
                    className={note.tone === 'warning' ? 'px-2 text-sm font-semibold' : 'px-2 text-sm'}
                    data-testid={`club-today-${note.id}`}
                  >
                    {note.text}
                  </p>
                ))}
                {notice ? (
                  <span className="px-2" data-testid="club-today-notice" data-notice={notice.kind}>
                    <StatusTag status={notice.kind === 'cancelled' ? 'canceled' : 'closed'}>
                      {notice.kind === 'closed'
                        ? t('activities.club.today.closed')
                        : notice.reason
                          ? t('activities.club.today.cancelledReason', { reason: notice.reason })
                          : t('activities.occurrences.status.cancelled')}
                    </StatusTag>
                  </span>
                ) : null}
                {occurrence.status === 'cancelled'
                  ? null
                  : entry.persons.map((target) => (
                      <PersonDeclaration
                        key={target.personId}
                        entry={entry}
                        person={target}
                        as={scope.as}
                        named={named}
                        wardIds={wardIds}
                        busy={busy}
                        onDeclare={(chosen, declared) => void declare(entry, chosen, declared)}
                      />
                    ))}
              </li>
            )
          })}
        </ul>
        <NextSessions entries={next} guardian={guardian} wardIds={wardIds} scope={scope} timeZone={timeZone} />
      </>
    )
  }

  const unsettled = coaches ? unsettledEntries(pastCoachQuery.data?.items ?? [], new Date()) : []
  const nothingWaits =
    !coordinates &&
    unsettled.length === 0 &&
    pending.length === 0 &&
    cover.mine.length === 0 &&
    cover.toConfirm.length === 0

  return (
    <>
      {actingAsMember || coaches ? (
        <section aria-labelledby="club-today-calendar" className={TILE_CLASS} data-testid="club-today-calendar-tile">
          <div className="flex flex-wrap items-center justify-between gap-x-4">
            <h2 id="club-today-calendar" className={TILE_HEADING_CLASS}>
              {t('activities.club.today.calendar')}
            </h2>
            <Link
              href={CLUB_CALENDAR_HREF}
              className="text-primary inline-flex min-h-11 items-center text-sm underline"
            >
              {t('activities.club.today.openCalendar')}
            </Link>
          </div>
          {actingAsMember ? (
            <div className="flex flex-col gap-2" data-testid="club-tile-calendar">
              {calendarBody}
              <p className="sr-only" aria-live="polite" data-testid="club-today-announcement">
                {announcement}
              </p>
            </div>
          ) : null}
          {coaches ? (
            <CoachSessions
              entries={coachQuery.data?.items ?? []}
              loading={!coachQuery.data && coachQuery.isFetching}
              failed={!coachQuery.data && !coachQuery.isFetching}
              onRetry={() => void coachQuery.refetch()}
              today={today}
              timeZone={timeZone}
              offersNewEvent={coachesAGroup(profile?.contexts ?? [])}
            />
          ) : null}
        </section>
      ) : null}
      <section aria-labelledby="club-today-attendance" className={TILE_CLASS} data-testid="club-today-attendance-tile">
        <h2 id="club-today-attendance" className={TILE_HEADING_CLASS}>
          {t('activities.club.today.attendance')}
        </h2>
        {coordinates ? <SectionCounts today={today} /> : null}
        {/* Attendance statistics phase 2 (#1706): the coach's Start card, inside this tile (R01.5). */}
        {profile?.contexts.includes('coach') ? <AttendanceStatsTodayPart /> : null}
        <UnsettledAlerts entries={unsettled} timeZone={timeZone} />
        <CoverRequestsToday mine={cover.mine} toConfirm={cover.toConfirm} timeZone={timeZone} />
        {pending.length > 0 ? (
          <ul className="flex flex-col" data-testid="club-tile-attendance">
            {pending.map(({ entry, person }) => (
              <li key={`${entry.occurrence.id}:${person.personId}`} className="border-b last:border-b-0">
                <Link
                  href={sessionHref(entry.occurrence.id, 'guardian', person.personId)}
                  className={LINK_CLASS}
                  data-testid="club-today-pending"
                >
                  <span className="refresh:flex refresh:items-center refresh:gap-2 text-sm">
                    <WardMarkerCircle wardIds={wardIds} personId={person.personId} name={person.firstName} />
                    <span>
                      {t('activities.club.today.waiting', {
                        name: person.firstName,
                        activity: entry.occurrence.activityName ?? '',
                        when: sessionMoment(new Date(entry.occurrence.startAt), locale, timeZone),
                      })}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
        {nothingWaits ? (
          <p className="text-muted-foreground text-sm" data-testid="club-today-nothing-waits">
            {t('activities.club.today.nothingWaits')}
          </p>
        ) : null}
      </section>
    </>
  )
}
