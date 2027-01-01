'use client'
// `/club/occurrences/[id]` (club spec UI row `/club/occurrences/[id]`, REQ-006, REQ-007; #32): one session for the
// member — activity, group, section, date, time, place with its address and a map link, coach — and, per concerned
// person (the member or each ward), the declaration status with the buttons the club's model offers; a guardian's
// decision on a ward's pending declaration ("Approve" / "Reject"); the called-up children the club setting and the
// consents allow; "declarations closed" once the session started; "only your guardian declares" under
// `guardian_only`. A session outside the caller's (or the wards') calendar is "not found". A person who coaches also
// reads it as the coach (E06-S15 #97): the coach of its group or its assigned coach gets "Running the session"
// (attendance list, cancellation); a coach of another group sees "This is not your session" and none of its data; a
// coach who is also a guardian gets the declarations and the coach block together on a ward's session. The coach row
// marks "Needs a coach" and "substitute: {name}", and the assigned coach reports an absence from the coach block
// (E06-S13 #95). E10-S07 (#272, REQ-A13, REQ-A15): the type badge and the section's dot under the title, the score of
// a match or sparring, and in the coach block "Take the session", "Message the group", the score form and the
// substitution history. E10-S08 (#273, REQ-A10): a section coordinator reads it as the coordinator (`?as=coordinator`
// from a section list or count, or by default when they do not coach) and gets the same block with the actions the
// read allows; a session of another section is "This is not your session". E24-S03 (#683, training outlines spec
// DD-O07a, M-O6): a staff reader (coach or coordinator) gets the spot `vereino:club:occurrence:sections` below the
// coach block, which `training` fills with the session's outline; without a provider the spot renders nothing. #922
// (parent lifts spec M-P1): every reader gets the spot `vereino:club:occurrence:member-sections` above it (`lifts`);
// #923 (M-P5): the staff spot also hosts the `lifts` Transport tab.
import * as React from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useQueryClient } from '@tanstack/react-query'
import { InjectionSpot } from '@open-mercato/ui/backend/injection/InjectionSpot'
import { surfaceRecordConflict } from '@open-mercato/ui/backend/conflicts'
import { ErrorMessage } from '@open-mercato/ui/backend/detail'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { Alert } from '@open-mercato/ui/primitives/alert'
import { Button } from '@open-mercato/ui/primitives/button'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import {
  badgeVariant,
  formatClockTime,
  formatDayHeading,
  formatTimeRange,
  MemberNotFound,
  MemberSkeleton,
  memberStaffScopes,
  DecisionCard,
  Notice,
  StatusTag,
  sectionVocabulary,
  useStyleRefresh,
  useVocabulary,
  useVocabularyT,
  VocabularyScope,
  vocabularyT,
} from '@vereino/ui'
import { sessionPageView, sessionPerspectives, type SessionReadState } from '../../lib/member-session'
import { coachBadge } from '../../lib/occurrence-list'
import { formatDeadline } from '../../lib/confirm-by'
import { closesEarly } from '../../lib/attendance-sheet'
import { declarationDecision } from '../../lib/declaration-decision'
import { placeMapHref } from '../../lib/venue'
import { ActivitiesClubFrame } from './ActivitiesClubFrame'
import { clubFirstScore } from '../../lib/score'
import { CoachSessionBlock } from './CoachSessionBlock'
import { resultText, useCompetitionResults } from './results-client'
import { CoveredByNotice, LongerAbsenceLink } from './SessionAbsenceNotice'
import { SessionCardFacts } from './SessionCardFacts'
import { WardMarkerCircle } from './WardMarker'
import {
  ATTENDANCE_LIST_QUERY_KEY,
  CALENDAR_QUERY_KEY,
  CLUB_CALENDAR_HREF,
  SESSION_QUERY_KEY,
  declarationChoices,
  declarationLabel,
  declarationState,
  decideDeclaration,
  declareAttendance,
  errorText,
  fullName,
  useMemberSession,
  type CalendarEntry,
  type CalendarPerson,
  type ClubProfile,
  type DeclaredValue,
  type SessionLoad,
} from './club-client'

type Perspective = 'self' | 'guardian'

/**
 * The spot below the coach block of a session read by its staff (training outlines spec DD-O07a, #683). Context:
 * `{ occurrence: { id, activityId, activityType, status, occurrenceDate, startAt, endAt }, as: 'coach' | 'coordinator',
 * liftsEnabled }` — `liftsEnabled` (the club switch from the profile; parent lifts spec M-P5, #923) lets the `lifts`
 * Transport tab make no call that answers 404 while lifts are off.
 */
const OCCURRENCE_SECTIONS_SPOT = 'vereino:club:occurrence:sections'
/**
 * The member spot of the session page (parent lifts spec M-P1, Q-LF12; #922): rendered for every reader (member and
 * staff views), above the staff spot, with the session, the reader's perspectives, `memberSession` (the member read
 * found the session: the reader or a ward is on it; #1908) and `liftsEnabled` (the club switch from the profile), so
 * the lifts widget makes no call that answers 404 while lifts are off or for a reader who is not eligible on the
 * session (a coordinator). A widget renders nothing when its feature does not apply.
 */
const OCCURRENCE_MEMBER_SECTIONS_SPOT = 'vereino:club:occurrence:member-sections'

function readState(enabled: boolean, query: { data?: SessionLoad; isError: boolean }): SessionReadState {
  if (!enabled) return 'off'
  if (query.data) return query.data.status
  return query.isError ? 'error' : 'loading'
}

function PersonDeclaration({
  entry,
  person,
  as,
  wardIds,
  busy,
  onDeclare,
  onDecide,
}: {
  entry: CalendarEntry
  person: CalendarPerson
  as: Perspective
  /** The guardian's wards in profile order: the child markers' colours (REQ-VS04). */
  wardIds: readonly string[]
  busy: boolean
  onDeclare: (person: CalendarPerson, declared: DeclaredValue) => void
  onDecide: (person: CalendarPerson, approve: boolean) => void
}) {
  const t = useVocabularyT(useT())
  const refresh = useStyleRefresh()
  const state = declarationState(entry.declarationKind, person.declaration)
  const pending = person.declaration?.declarationStatus === 'pending_guardian'
  // #1909: nobody is "Expected" at a session that will not take place; each person carries a neutral "Cancelled".
  const cancelled = entry.occurrence.status === 'cancelled'
  const guardianDecides = as === 'guardian' && pending && entry.declarationsOpen
  const canDeclare = entry.declarationsOpen && person.canDeclare
  // New app style (AC-VS03, #2163): a decision that waits for this viewer is the yellow card, an answered one the white
  // card with its status band; the same buttons sit inside. With the switch off the card stays as it was.
  const decision = refresh
    ? declarationDecision({
        kind: entry.declarationKind,
        sessionStatus: entry.occurrence.status,
        declaration: person.declaration,
        canAnswer: canDeclare,
        guardianDecides,
      })
    : null
  const name = (
    <span className="refresh:flex refresh:min-w-0 refresh:items-center refresh:gap-2">
      {as === 'guardian' ? (
        <WardMarkerCircle wardIds={wardIds} personId={person.personId} name={person.firstName} size="md" />
      ) : null}
      <span className="font-semibold">{fullName(person)}</span>
    </span>
  )
  const tags = (
    <>
      {/* Match call-up (#1927, REQ-SQ02): the own child's status once a squad was sent; none while cancelled. */}
      {!cancelled && typeof person.calledUp === 'boolean' ? (
        <span data-testid="club-session-call-up-status" data-called-up={person.calledUp ? 'true' : 'false'}>
          <StatusTag status={person.calledUp ? 'success' : 'neutral'}>
            {t(person.calledUp ? 'activities.club.squad.calledUp' : 'activities.club.squad.notCalledUp')}
          </StatusTag>
        </span>
      ) : null}
    </>
  )
  const declarationTag = (
    <span data-testid="club-session-declaration" data-cancelled={cancelled ? 'true' : undefined}>
      {cancelled ? (
        <StatusTag status="neutral">{t('activities.occurrences.status.cancelled')}</StatusTag>
      ) : (
        <StatusTag status={badgeVariant(state.tone)}>
          {declarationLabel(t, entry.declarationKind, person.declaration)}
        </StatusTag>
      )}
    </span>
  )
  const body = (
    <>
      {person.guardianOnly ? (
        <p className="text-muted-foreground text-sm">{t('activities.club.session.guardianOnly')}</p>
      ) : null}
      {as === 'self' && person.needsGuardianConfirmation && person.canDeclare ? (
        <p className="text-muted-foreground text-sm">{t('activities.club.session.needsGuardian')}</p>
      ) : null}
      {guardianDecides ? (
        <div className="flex flex-col gap-2" data-testid="club-session-decision">
          <p className="text-sm">
            {t('activities.club.session.pendingDecision', {
              name: person.firstName,
              answer: t(`activities.club.declared.${person.declaration?.declared ?? 'unknown'}`),
            })}
          </p>
          <div className="xs:refresh:grid xs:refresh:grid-cols-2 flex flex-wrap gap-2">
            <Button
              type="button"
              className="refresh:h-auto refresh:min-h-12 refresh:max-w-full refresh:whitespace-normal min-h-11"
              disabled={busy}
              onClick={() => {
                onDecide(person, true)
              }}
            >
              {t('activities.club.actions.approve')}
              <span className="sr-only"> — {person.firstName}</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              className="refresh:h-auto refresh:min-h-12 refresh:max-w-full refresh:whitespace-normal min-h-11"
              disabled={busy}
              onClick={() => {
                onDecide(person, false)
              }}
            >
              {t('activities.club.actions.reject')}
              <span className="sr-only"> — {person.firstName}</span>
            </Button>
          </div>
        </div>
      ) : null}
      {person.declaration?.absenceNoticeId ? (
        <CoveredByNotice noticeId={person.declaration.absenceNoticeId} occurrenceId={entry.occurrence.id} />
      ) : null}
      {canDeclare ? (
        <div className="xs:refresh:grid xs:refresh:grid-cols-2 flex flex-wrap gap-2">
          {declarationChoices(entry.declarationKind, person.declaration).map((choice) => {
            const current =
              person.declaration?.declarationStatus === 'final' && person.declaration.declared === choice.declared
            return (
              <Button
                key={choice.declared}
                type="button"
                variant={choice.tone === 'primary' ? 'default' : 'outline'}
                className="refresh:h-auto refresh:min-h-12 refresh:max-w-full refresh:whitespace-normal min-h-11"
                disabled={busy || current}
                aria-pressed={current}
                data-declared={choice.declared}
                onClick={() => {
                  onDeclare(person, choice.declared)
                }}
              >
                {t(`activities.club.actions.${choice.key}`)}
                <span className="sr-only"> — {person.firstName}</span>
              </Button>
            )
          })}
        </div>
      ) : null}
      {canDeclare && !person.declaration?.absenceNoticeId ? (
        <LongerAbsenceLink person={person} occurrenceId={entry.occurrence.id} />
      ) : null}
    </>
  )
  if (decision) {
    return (
      <li data-testid="club-session-person" data-decision={decision.state}>
        <DecisionCard
          id={`club-session-person-${person.personId}`}
          title={name}
          description={
            <span className="flex flex-wrap items-center gap-2">
              {tags}
              {declarationTag}
            </span>
          }
          outcome={
            decision.state === 'decided'
              ? { kind: decision.kind, label: declarationLabel(t, entry.declarationKind, person.declaration) }
              : null
          }
        >
          <div className="col-span-full flex flex-col gap-3">{body}</div>
        </DecisionCard>
      </li>
    )
  }
  return (
    <li
      className="bg-card refresh:rounded-card flex flex-col gap-3 rounded-lg border p-4"
      data-testid="club-session-person"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex min-w-0 flex-wrap items-center gap-2">
          {name}
          {tags}
        </span>
        {declarationTag}
      </div>
      {body}
    </li>
  )
}

/** The coach of the session with "Needs a coach" or "substitute: {name}" (README M-04, E06-S13 #95, REQ-A13). */
function CoachName({ occurrence }: { occurrence: CalendarEntry['occurrence'] }) {
  const t = useVocabularyT(useT())
  const badge = coachBadge(occurrence)
  if (badge === 'needs_coach') {
    return (
      <span data-testid="club-session-coach-needed">
        <StatusTag status="neutral">{t('activities.club.session.needsCoach')}</StatusTag>
      </span>
    )
  }
  if (badge === 'substitution' && occurrence.coachName) {
    return (
      <span data-testid="club-session-substitution">
        {t('activities.club.session.substituteCoach', { name: occurrence.coachName })}
      </span>
    )
  }
  return <span>{occurrence.coachName ?? t('activities.common.empty')}</span>
}

function Session({ profile, id }: { profile: ClubProfile; id: string }) {
  const baseT = useT()
  const locale = useLocale()
  const queryClient = useQueryClient()
  const searchParams = useSearchParams()
  const perspectives = sessionPerspectives(searchParams.get('as'), {
    hasWards: profile.wards.length > 0,
    coaches: profile.contexts.includes('coach'),
    coordinates: memberStaffScopes(profile).includes('coordinator'),
    isParticipant: profile.isParticipant === true,
  })
  // Staff without a member side make no member read: their own calendar holds no session (#483).
  const memberRead = perspectives.member !== null
  const as: Perspective = perspectives.member ?? 'self'
  const personId = searchParams.get('personId')
  const query = useMemberSession(id, as, personId, memberRead)
  const staffAs = perspectives.staff ?? 'coach'
  const coachQuery = useMemberSession(id, staffAs, null, perspectives.staff !== null)
  const view = sessionPageView(readState(memberRead, query), readState(perspectives.staff !== null, coachQuery))
  // Section vocabulary spec REQ-SV02 (#1680): the session's section speaks its own words for people; the base texts
  // until the vocabulary map answers (J-SV01 step 5).
  const vocabularyMap = useVocabulary(apiCall)
  const readEntry =
    (query.data?.status === 'ok' ? query.data.entry : null) ??
    (coachQuery.data?.status === 'ok' ? coachQuery.data.entry : null)
  const vocabulary = sectionVocabulary(vocabularyMap, readEntry?.occurrence.sectionId ?? null)
  const t = React.useMemo(() => vocabularyT(baseT, vocabulary), [baseT, vocabulary])
  // Any-discipline spec REQ-AD09 (#1503): a member reads the results of their own and their wards' only.
  const memberType = query.data?.status === 'ok' ? query.data.entry.occurrence.activityType : null
  const resultsQuery = useCompetitionResults(id, memberRead && memberType === 'competition')
  const [busy, setBusy] = React.useState(false)
  const [announcement, setAnnouncement] = React.useState('')

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: [SESSION_QUERY_KEY] })
    await queryClient.invalidateQueries({ queryKey: [CALENDAR_QUERY_KEY] })
    // The absent children named in the coach block (#1469) come from the attendance list.
    await queryClient.invalidateQueries({ queryKey: [ATTENDANCE_LIST_QUERY_KEY] })
  }

  // The buttons stay disabled until the refresh after a write has brought the new declaration lock tokens: released
  // earlier, a quick second answer sent the spent `updatedAt` and the server answered 409 (#1867, lesson
  // `release-row-buttons-after-the-refresh-not-before`). The ref refuses a click that lands before React re-renders.
  const writing = React.useRef(false)
  const run = async (write: () => Promise<void>, success: string, failure: string) => {
    if (writing.current) return
    writing.current = true
    setBusy(true)
    try {
      await write()
      setAnnouncement(success)
      flash(success, 'success')
    } catch (error: unknown) {
      // A change made meanwhile (another guardian, the ward) shows the shared conflict bar; the page then refreshes.
      if (!surfaceRecordConflict(error, t)) flash(errorText(error, failure), 'error')
    } finally {
      try {
        await refresh()
      } finally {
        writing.current = false
        setBusy(false)
      }
    }
  }

  const back = (
    <Link href={CLUB_CALENDAR_HREF} className="text-primary inline-flex min-h-11 items-center text-sm underline">
      {t('activities.club.session.back')}
    </Link>
  )

  if (view.kind === 'loading') return <MemberSkeleton shape="rows" label={t('activities.club.session.loading')} />
  if (view.kind === 'error') {
    return (
      <ErrorMessage
        label={t('activities.club.errors.session')}
        action={
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={() => {
              if (memberRead) void query.refetch()
              if (perspectives.staff) void coachQuery.refetch()
            }}
          >
            {t('activities.club.actions.retry')}
          </Button>
        }
      />
    )
  }
  if (view.kind === 'not_found' || view.kind === 'not_yours') {
    return (
      <MemberNotFound
        back={back}
        title={t(
          view.kind === 'not_yours' ? 'activities.club.session.notYoursTitle' : 'activities.club.session.notFoundTitle',
        )}
        message={t(view.kind === 'not_yours' ? 'activities.club.session.notYours' : 'activities.club.session.notFound')}
        data-testid="club-session-missing"
      />
    )
  }
  const memberEntry = query.data?.status === 'ok' ? query.data.entry : null
  const coachEntry = coachQuery.data?.status === 'ok' ? coachQuery.data.entry : null
  // Both reads describe the same session; the member's carries the declarations, the coach's the summary.
  const entry = memberEntry ?? coachEntry
  if (!entry) return null
  const { occurrence } = entry
  const startsAt = new Date(occurrence.startAt)
  // The pinned place, else an OpenStreetMap search by the name and the address — a typed venue's too (REQ-A08).
  const map = placeMapHref({
    name: occurrence.placeName,
    address: occurrence.placeAddress,
    geoLat: occurrence.placeGeoLat,
    geoLng: occurrence.placeGeoLng,
  })
  const rows: Array<[string, React.ReactNode]> = [
    [t('activities.club.session.date'), formatDayHeading(occurrence.occurrenceDate, locale)],
    // DD-43: the gathering time comes first, and a session without one shows no row.
    ...(occurrence.gatheringAt
      ? ([
          [
            t('activities.gathering.label'),
            <span key="gathering" className="font-semibold" data-testid="club-session-gathering">
              {formatClockTime(new Date(occurrence.gatheringAt), locale, entry.timeZone)}
            </span>,
          ],
        ] satisfies Array<[string, React.ReactNode]>)
      : []),
    [t('activities.club.session.time'), formatTimeRange(startsAt, new Date(occurrence.endAt), locale, entry.timeZone)],
    // REQ-A07 (M-04): the declaration deadline of a `confirm` session, and once it passed, that it did.
    ...(occurrence.confirmBy && occurrence.status === 'planned' && entry.declarationsOpen
      ? ([
          [
            occurrence.deadlinePassed ? t('activities.deadline.over') : t('activities.deadline.label'),
            <span
              key="deadline"
              className={occurrence.deadlinePassed ? 'font-semibold' : undefined}
              data-testid="club-session-deadline"
              data-passed={occurrence.deadlinePassed ? 'true' : 'false'}
            >
              {formatDeadline(new Date(occurrence.confirmBy), locale, entry.timeZone)}
            </span>,
          ],
        ] satisfies Array<[string, React.ReactNode]>)
      : []),
    [t('activities.club.session.group'), [occurrence.groupName, occurrence.sectionName].filter(Boolean).join(' · ')],
    [
      t('activities.club.session.place'),
      <span key="place" className="flex flex-col gap-1">
        <span>{occurrence.placeName ?? t('activities.common.empty')}</span>
        {occurrence.placeAddress ? (
          <span className="text-muted-foreground text-sm" data-testid="club-session-address">
            {occurrence.placeAddress}
          </span>
        ) : null}
        {map ? (
          <a
            href={map}
            target="_blank"
            rel="noreferrer noopener"
            className="text-primary inline-flex min-h-11 items-center text-sm underline"
            data-testid="club-session-map"
          >
            {t('activities.club.session.map')}
          </a>
        ) : null}
      </span>,
    ],
    [t('activities.club.session.coach'), <CoachName key="coach" occurrence={occurrence} />],
  ]
  // REQ-A15: the score of a match or sparring, for everyone who reads the session.
  if (occurrence.score) {
    rows.push([
      t('activities.score.label'),
      <span key="score" className="flex flex-col gap-1" data-testid="club-session-score">
        <span className="text-lg font-semibold">{clubFirstScore(occurrence.score, occurrence.isAway === true)}</span>
        {occurrence.score.note ? <span className="text-muted-foreground text-sm">{occurrence.score.note}</span> : null}
      </span>,
    ])
  }
  // REQ-AD09: the member's own and the wards' results of a competition; nothing when none was recorded.
  // A reader who is also staff gets every result from the read; the member details keep their own persons only.
  const ownPersons = new Set(memberEntry?.persons.map((person) => person.personId) ?? [])
  const ownResults = (resultsQuery.data?.items ?? []).filter((result) => ownPersons.has(result.personId))
  if (ownResults.length > 0) {
    rows.push([
      t('activities.results.title'),
      <ul key="results" className="flex flex-col gap-1" data-testid="club-session-results">
        {ownResults.map((result) => (
          <li key={result.personId} data-person-id={result.personId}>
            {t('activities.results.memberLine', {
              name: result.personName ?? '',
              result: resultText(t, result),
            })}
          </li>
        ))}
      </ul>,
    ])
  }
  if (occurrence.opponentName) {
    rows.push([
      t('activities.club.session.opponent'),
      <span key="opponent" data-testid="club-session-opponent">
        {occurrence.opponentName}
      </span>,
    ])
  }
  if (occurrence.invitedTeamNames.length > 0) {
    rows.push([
      // Club events spec REQ-T03, REQ-T04 (M-04): a part's teams are the tournament's visiting teams.
      t(occurrence.clubEvent ? 'activities.club.session.visitingTeams' : 'activities.club.session.invitedTeams'),
      <ul key="teams" className="flex flex-col gap-1" data-testid="club-session-invited-teams">
        {occurrence.invitedTeamNames.map((name, index) => (
          <li key={`${String(index)}:${name}`}>{name}</li>
        ))}
      </ul>,
    ])
  }

  return (
    <VocabularyScope vocabulary={vocabulary}>
      {back}
      <div className="flex flex-col gap-2">
        <h1 className="refresh:text-3xl refresh:font-extrabold text-2xl font-semibold" data-testid="club-session-title">
          {occurrence.activityName ?? t('activities.club.session.untitled')}
        </h1>
        {/* REQ-A13 (M-04): the type, the section's dot, the map of an away venue and the substitute. */}
        <SessionCardFacts
          occurrence={occurrence}
          showMap={false}
          className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm"
        />
        <div className="flex flex-wrap gap-2">
          {/* #1909: how to declare means nothing once the session is cancelled. */}
          {occurrence.status !== 'cancelled' ? (
            <span data-testid="club-session-kind">
              <StatusTag status="neutral">{t(`activities.club.kind.${entry.declarationKind}`)}</StatusTag>
            </span>
          ) : null}
          {occurrence.status !== 'planned' ? (
            <StatusTag status={occurrence.status === 'cancelled' ? 'canceled' : 'success'}>
              {t(`activities.occurrences.status.${occurrence.status}`)}
            </StatusTag>
          ) : null}
        </div>
      </div>
      {occurrence.status === 'cancelled' ? (
        <Alert style="light" status="error" data-testid="club-session-cancelled">
          <p className="max-w-prose">
            {occurrence.cancelReason
              ? t('activities.occurrences.cancelled.reason', { reason: occurrence.cancelReason })
              : t('activities.occurrences.cancelled.title')}
          </p>
          {/* #2094 (P41): the reader who runs the session learns who can restore it; members need no such line.
              #2128 (P53): only while the session has not ended, as the restore is refused after that. */}
          {coachEntry && closesEarly(occurrence.endAt, new Date()) ? (
            <p className="max-w-prose text-sm" data-testid="club-session-cancelled-recovery">
              {t('activities.club.recovery.cancelled')}
            </p>
          ) : null}
        </Alert>
      ) : null}
      {/* #1469: the reader who runs the session gets "Running the session" first, so the attendance list is on the
          phone's first screen; the details follow. Members see the details first. */}
      {coachEntry ? (
        <CoachSessionBlock
          entry={coachEntry}
          as={staffAs}
          timeZone={entry.timeZone}
          selfPersonId={profile.person.id}
          absenceLabel={[
            occurrence.activityName ?? t('activities.club.session.untitled'),
            `${formatDayHeading(occurrence.occurrenceDate, locale)} ${formatClockTime(startsAt, locale, entry.timeZone)}`,
          ].join(', ')}
          onCancelled={async (message) => {
            if (message) {
              setAnnouncement(message)
              flash(message, 'success')
            }
            await refresh()
          }}
        />
      ) : null}
      {/* New app style (M-04, #2163): the details as rows of one card, a line between them. */}
      <section
        className="bg-card refresh:rounded-card refresh:py-1 rounded-lg border p-4"
        aria-label={t('activities.club.session.details')}
      >
        <dl className="refresh:sm:grid-cols-1 refresh:gap-0 refresh:divide-y grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
          {rows.map(([label, value]) => (
            <div key={label} className="refresh:py-3 flex min-w-0 flex-col gap-1">
              <dt className="text-muted-foreground refresh:text-sm text-xs">{label}</dt>
              <dd className="refresh:text-base refresh:font-semibold text-sm break-words">
                {value || t('activities.common.empty')}
              </dd>
            </div>
          ))}
        </dl>
      </section>
      <InjectionSpot
        spotId={OCCURRENCE_MEMBER_SECTIONS_SPOT}
        context={{
          occurrence: {
            id: occurrence.id,
            activityId: occurrence.activityId,
            activityType: occurrence.activityType,
            status: occurrence.status,
            occurrenceDate: occurrence.occurrenceDate,
            startAt: occurrence.startAt,
            endAt: occurrence.endAt,
          },
          as: memberRead ? as : null,
          memberSession: memberEntry !== null,
          staffAs: coachEntry ? staffAs : null,
          liftsEnabled: profile.club.liftsEnabled === true,
        }}
      />
      {coachEntry ? (
        <InjectionSpot
          spotId={OCCURRENCE_SECTIONS_SPOT}
          context={{
            occurrence: {
              id: occurrence.id,
              activityId: occurrence.activityId,
              activityType: occurrence.activityType,
              status: occurrence.status,
              occurrenceDate: occurrence.occurrenceDate,
              startAt: occurrence.startAt,
              endAt: occurrence.endAt,
            },
            as: staffAs,
            liftsEnabled: profile.club.liftsEnabled === true,
          }}
        />
      ) : null}
      {!entry.declarationsOpen && occurrence.status === 'planned' ? (
        <Notice data-testid="club-session-closed">
          <p className="max-w-prose">{t('activities.club.session.closed')}</p>
        </Notice>
      ) : null}
      {memberEntry ? (
        <section aria-labelledby="club-session-declarations" className="flex flex-col gap-3">
          <h2 id="club-session-declarations" className="refresh:text-xl refresh:font-extrabold text-lg font-semibold">
            {t('activities.club.session.declarations')}
          </h2>
          {occurrence.deadlinePassed && entry.declarationsOpen ? (
            <Notice data-testid="club-session-deadline-passed">
              <p className="max-w-prose">
                {t(as === 'self' ? 'activities.deadline.passedHintSelf' : 'activities.deadline.passedHint')}
              </p>
            </Notice>
          ) : null}
          <ul className="flex flex-col gap-3">
            {entry.persons.map((person) => (
              <PersonDeclaration
                key={person.personId}
                entry={entry}
                person={person}
                as={as}
                wardIds={profile.wards.map((ward) => ward.personId)}
                busy={busy}
                onDeclare={(target, declared) =>
                  void run(
                    () =>
                      declareAttendance(
                        { occurrenceId: occurrence.id, personId: target.personId, declared },
                        t('activities.club.errors.declare'),
                        target.declaration?.updatedAt ?? null,
                      ),
                    t('activities.club.flash.declared'),
                    t('activities.club.errors.declare'),
                  )
                }
                onDecide={(target, approve) => {
                  const shown = target.declaration
                  if (!shown) return
                  void run(
                    () =>
                      decideDeclaration(
                        shown.attendanceId,
                        approve,
                        t('activities.club.errors.decide'),
                        shown.updatedAt,
                      ),
                    t(approve ? 'activities.club.flash.approved' : 'activities.club.flash.rejected'),
                    t('activities.club.errors.decide'),
                  )
                }}
              />
            ))}
          </ul>
        </section>
      ) : null}
      <p className="sr-only" aria-live="polite" data-testid="club-session-announcement">
        {announcement}
      </p>
      {entry.calledUpChildren ? (
        <section aria-labelledby="club-session-called-up" className="flex flex-col gap-2">
          <h2 id="club-session-called-up" className="refresh:text-xl refresh:font-extrabold text-lg font-semibold">
            {t('activities.club.session.calledUp')}
          </h2>
          {entry.calledUpChildren.length > 0 ? (
            <ul className="flex flex-wrap gap-2" data-testid="club-session-called-up">
              {entry.calledUpChildren.map((child) => (
                <li key={child.personId}>
                  <StatusTag status="neutral">{fullName(child)}</StatusTag>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground text-sm">{t('activities.club.session.calledUpEmpty')}</p>
          )}
        </section>
      ) : null}
    </VocabularyScope>
  )
}

export function ClubSessionPage({ id }: { id: string }) {
  return <ActivitiesClubFrame>{(profile) => <Session profile={profile} id={id} />}</ActivitiesClubFrame>
}
