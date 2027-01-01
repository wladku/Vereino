'use client'
// `/club/occurrences/[id]/attendance` (club spec UI row `/club/occurrences/[id]/attendance`, glossary *Actual
// attendance*; R11, D-026; AC-007; #33): the coach's list of a session — the summary line per the declaration kind, each
// person with what the declarations say and, once the session started, `present` / `absent` / `late`; "Save" and "Close
// session" (with a confirmation) save the changed marks against the session version. A save by someone else meanwhile
// shows the shared conflict bar and refreshes the list while the coach's selections stay. A coach of another group sees
// "not your session" (403), an unknown session "not found". A coach also finds there the consenting guardians'
// contacts (#34). E06-S17 (#99): "All declared present" fills the unmarked "yes" declarations; the close confirmation
// says how many unmarked persons are recorded absent, whether the session is still running and to whom the unit is
// credited; Ctrl/Cmd+Enter starts the close; a closed save names the present count and returns to Today; an empty list
// links a coordinator to the group roster; on a phone the actions stay in a sticky bar above the bottom navigation.
// #139: a planned session is also cancelled from here ("the session will not take place"), with M-04's dialog — unless
// the club setting `coach_may_cancel` is off and the caller only coaches the session (`mayCancel: false`, #199). A
// session whose end has passed is settled as not held instead ("The session did not take place", no notice; #1948).
// E06-S13 (#95): the assigned coach reports an absence here before the session starts; "Needs a coach" marks a
// session without one. E10-S07 (#272, REQ-A14): the quick fill follows the declaration kind — a training fills the
// expected participants — and says why when nothing is left to fill; the list opens 30 minutes before the start
// (DD-A13) and says when. Training outlines and medical expiry spec M-O2 (#682): for a reader holding
// `people.medical.view` each person carries the medical certificate chip, and "Medical: not valid" narrows the list to
// the red ones (the marks of the hidden rows stay as they are). Sign-up form spec DD-J12 (#801): below the list the
// spot `vereino:club:occurrence:attendance:extra` lets another module add a block about the session (`enrolment`'s
// "Trial participants" card); the context names the session only, and the widget reads and saves its own data.
// #2101: before the start of a `confirm` session, "Remind who has not answered" e-mails the families without an answer
// their personal declaration link, once per session; the list then says when the reminder was sent.
// New app style (coach-attendance mockup, J-VS02; #2164): the header is a card with a counter of the marked persons;
// the rows are one card of lines; the three marks are 46 px high, a chosen mark carries its icon and status colour —
// present success with a tick, absent error with a cross, late neutral with `Timer` (never yellow, DD-VS05); the sticky
// save bar stays on `--member-nav-height`. No bulk "mark everyone present" is added (LQ-04): the existing quick fill
// stays as it was. Only `refresh:` classes and elements hidden outside `html.vr`, so the old look is unchanged.
import * as React from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Check, Timer, X } from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { useConfirmDialog } from '@open-mercato/ui/backend/confirm-dialog'
import { InjectionSpot } from '@open-mercato/ui/backend/injection/InjectionSpot'
import { surfaceRecordConflict } from '@open-mercato/ui/backend/conflicts'
import { ErrorMessage } from '@open-mercato/ui/backend/detail'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { Alert } from '@open-mercato/ui/primitives/alert'
import { Button } from '@open-mercato/ui/primitives/button'
import { SegmentedControl, SegmentedControlItem } from '@open-mercato/ui/primitives/segmented-control'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import {
  CLUB_HOME_HREF,
  formatClockTime,
  formatDayHeading,
  formatTimeRange,
  isMedicalNotValid,
  MedicalStatusTag,
  MemberSkeleton,
  Notice,
  StatusTag,
  type MedicalStatusItem,
  SectionVocabularyScope,
  useVocabularyT,
} from '@vereino/ui'
import {
  closesEarly,
  groupRosterHref,
  isCloseShortcut,
  presentCount,
  quickFill,
  seesRosterLink,
  sheetEntries,
  unmarkedPersonIds,
} from '../../lib/attendance-sheet'
import { needsCoach } from '../../lib/activities-rules'
import { formatDeadline } from '../../lib/confirm-by'
import { sessionTitle } from '../../lib/session-title'
import { ActivitiesClubFrame } from './ActivitiesClubFrame'
import { AttendanceNoticeTag, ReportForRowLink } from './AttendanceAbsenceNotice'
import { CancelSessionDialog, hasEnded } from './CoachSessionBlock'
import { GuardianContacts } from './GuardianContacts'
import { ClosedByLine } from '../ClosedByLine'
import { ReportAbsence } from './ReportAbsence'
import { useMedicalLabels, useMedicalStatuses } from './useMedicalStatuses'
import {
  ACTUAL_VALUES,
  ATTENDANCE_LIST_QUERY_KEY,
  CALENDAR_QUERY_KEY,
  CLUB_CALENDAR_HREF,
  errorText,
  remindUnanswered,
  saveAttendance,
  summaryLine,
  useAttendanceList,
  type ActualValue,
  type AttendanceList,
  type AttendanceRow,
  type Expectation,
} from './club-client'

/** The spot below the attendance list (DD-J12): blocks of other modules about this session. */
export const ATTENDANCE_EXTRA_SPOT = 'vereino:club:occurrence:attendance:extra'

/**
 * A chosen mark in the new look (DD-VS05, J-VS02): its status colour and icon, so the state never rests on colour
 * alone; late is neutral with `Timer`, never yellow.
 */
const ACTUAL_LOOK: Record<ActualValue, { className: string; Icon: typeof Check }> = {
  present: {
    className: 'refresh:aria-checked:bg-status-success-bg refresh:aria-checked:text-status-success-text',
    Icon: Check,
  },
  late: {
    className: 'refresh:aria-checked:bg-status-neutral-bg refresh:aria-checked:text-status-neutral-text',
    Icon: Timer,
  },
  absent: {
    className: 'refresh:aria-checked:bg-status-error-bg refresh:aria-checked:text-status-error-text',
    Icon: X,
  },
}

/** The badge tone of what the declarations say about a person. */
const EXPECTATION_VARIANT: Record<Expectation, 'neutral' | 'success' | 'declined'> = {
  expected: 'neutral',
  absent: 'declined',
  confirmed: 'success',
  declined: 'declined',
  unanswered: 'neutral',
}

function rowName(row: AttendanceRow, fallback: string): string {
  return [row.firstName, row.lastName].filter(Boolean).join(' ') || fallback
}

/** The marks the coach chose on this page, by person; a person absent from the map shows the saved mark. */
type Selections = Map<string, ActualValue | null>

function AttendanceRowItem({
  row,
  occurrenceId,
  mayReport,
  editable,
  selected,
  busy,
  onSelect,
  medical,
}: {
  row: AttendanceRow
  occurrenceId: string
  /** The session is planned: a notice may still be reported for the person (J-AN05). */
  mayReport: boolean
  editable: boolean
  selected: ActualValue | null
  busy: boolean
  onSelect: (personId: string, actual: ActualValue | null) => void
  /** The person's medical status, when the reader may see it (M-O2). */
  medical: MedicalStatusItem | null
}) {
  const t = useVocabularyT(useT())
  const { labels: medicalLabels, formatDate: medicalDate } = useMedicalLabels()
  const name = rowName(row, t('activities.common.empty'))
  const groupId = `attendance-${row.personId}`
  return (
    <li
      className="bg-card refresh:rounded-none refresh:border-0 refresh:border-b refresh:last:border-b-0 flex flex-col gap-1 rounded-lg border px-3 py-2"
      data-testid="club-attendance-row"
    >
      {/* #1464: the name and the tags on one line on a phone; the tags wrap to one small line when they do not fit. */}
      <div className="flex flex-wrap items-center gap-x-2">
        <span className="mr-auto font-semibold" id={`${groupId}-name`}>
          {name}
        </span>
        <span className="flex flex-wrap items-center gap-1">
          <span data-testid="club-attendance-expectation">
            <StatusTag status={EXPECTATION_VARIANT[row.expectation]}>
              {t(`activities.club.attendance.expectation.${row.expectation}`)}
            </StatusTag>
          </span>
          {medical ? (
            <MedicalStatusTag
              item={medical}
              labels={medicalLabels}
              formatDate={medicalDate}
              personId={row.personId}
              data-testid="club-attendance-medical"
            />
          ) : null}
        </span>
      </div>
      {!row.onRoster ? <p className="text-muted-foreground text-sm">{t('activities.club.attendance.guest')}</p> : null}
      {row.absenceNotice ? (
        <AttendanceNoticeTag notice={row.absenceNotice} occurrenceId={occurrenceId} name={name} />
      ) : mayReport && row.onRoster && !row.actual ? (
        <ReportForRowLink row={row} occurrenceId={occurrenceId} name={name} />
      ) : null}
      {editable ? (
        // #1464: the three marks as one segmented row of equal buttons (Radix radio group: one choice, arrow keys);
        // the "Clear" slot keeps its width when empty, so the segments do not move when a mark is chosen.
        <div className="flex items-center gap-1">
          <SegmentedControl
            aria-labelledby={`${groupId}-name`}
            className="refresh:gap-1 refresh:bg-transparent flex h-auto min-w-0 flex-1 border-0 p-0"
            value={selected ?? ''}
            disabled={busy}
            onValueChange={(value: string) => {
              onSelect(row.personId, value as ActualValue)
            }}
          >
            {ACTUAL_VALUES.map((value) => {
              const look = ACTUAL_LOOK[value]
              return (
                <SegmentedControlItem
                  key={value}
                  value={value}
                  data-actual={value}
                  className={`refresh:min-h-11.5 refresh:gap-1 refresh:border refresh:border-input refresh:rounded-md refresh:aria-checked:border-transparent h-auto min-h-11 min-w-0 flex-1 basis-0 px-1 text-sm ${look.className}`}
                >
                  {selected === value ? (
                    <look.Icon aria-hidden="true" className="refresh:inline hidden size-4 shrink-0" />
                  ) : null}
                  {t(`activities.club.attendance.actual.${value}`)}
                </SegmentedControlItem>
              )
            })}
          </SegmentedControl>
          {selected ? (
            <Button
              type="button"
              variant="ghost"
              className="size-11 p-0"
              disabled={busy}
              onClick={() => {
                onSelect(row.personId, null)
              }}
            >
              <X aria-hidden="true" className="size-5" />
              <span className="sr-only">
                {t('activities.club.attendance.clear')} — {name}
              </span>
            </Button>
          ) : (
            <span aria-hidden="true" className="size-11" />
          )}
        </div>
      ) : row.actual ? (
        <p className="text-sm" data-testid="club-attendance-actual">
          {t(`activities.club.attendance.actual.${row.actual}`)}
        </p>
      ) : null}
      {row.actual && row.markedAsRole ? (
        <p className="text-muted-foreground text-xs" data-testid="club-attendance-marked-by">
          {t('activities.club.attendance.markedBy', {
            name: row.markedByName ?? t('activities.common.empty'),
            role: t(`activities.club.attendance.role.${row.markedAsRole}`),
          })}
        </p>
      ) : null}
    </li>
  )
}

function Attendance({ id, selfPersonId }: { id: string; selfPersonId: string }) {
  const t = useVocabularyT(useT())
  const query = useAttendanceList(id)

  if (!query.data && query.isFetching)
    return <MemberSkeleton shape="rows" label={t('activities.club.attendance.loading')} />
  if (!query.data) {
    return (
      <ErrorMessage
        label={t('activities.club.errors.attendance')}
        action={
          <Button type="button" variant="outline" className="min-h-11" onClick={() => void query.refetch()}>
            {t('activities.club.actions.retry')}
          </Button>
        }
      />
    )
  }
  if (query.data.status !== 'ok') {
    return (
      <>
        <BackLink />
        <Notice data-testid="club-attendance-missing">
          <p className="max-w-prose">
            {t(
              query.data.status === 'forbidden'
                ? 'activities.club.attendance.forbidden'
                : 'activities.club.attendance.notFound',
            )}
          </p>
        </Notice>
      </>
    )
  }
  // Section vocabulary spec REQ-SV02 (#1680): the attendance list speaks the session's section's words for people.
  return (
    <SectionVocabularyScope call={apiCall} sectionId={query.data.list.occurrence.sectionId}>
      <AttendanceSheet id={id} list={query.data.list} selfPersonId={selfPersonId} />
    </SectionVocabularyScope>
  )
}

/**
 * "Remind who has not answered" (#2101): the personal declaration link to the families of the participants without an
 * answer, once per session and after a confirmation; afterwards the list says when it was sent.
 */
function FamilyReminder({ id, list, onSent }: { id: string; list: AttendanceList; onSent: (message: string) => void }) {
  const t = useVocabularyT(useT())
  const locale = useLocale()
  const queryClient = useQueryClient()
  const { confirm, ConfirmDialogElement } = useConfirmDialog()
  const [busy, setBusy] = React.useState(false)
  const reminder = list.familyReminder
  if (!reminder) return null
  if (reminder.sentAt) {
    return (
      <p className="text-muted-foreground text-sm" data-testid="club-attendance-reminded">
        {t('activities.club.attendance.remind.sentAt', {
          at: formatDeadline(new Date(reminder.sentAt), locale, list.timeZone),
        })}
      </p>
    )
  }
  if (!reminder.offered) return null
  const remind = async () => {
    const confirmed = await confirm({
      title: t('activities.club.attendance.remind.confirmTitle'),
      text: t('activities.club.attendance.remind.confirmText', {
        count: list.unansweredCount ?? list.summary.unanswered,
      }),
      confirmText: t('activities.club.attendance.remind.confirm'),
      cancelText: t('activities.common.cancel'),
    })
    if (!confirmed) return
    setBusy(true)
    try {
      const answer = await remindUnanswered(id, t('activities.club.attendance.remind.error'))
      onSent(
        answer.sent
          ? t('activities.club.attendance.remind.done', { count: answer.recipients })
          : t('activities.club.attendance.remind.nobody'),
      )
    } catch (error: unknown) {
      flash(errorText(error, t('activities.club.attendance.remind.error')), 'error')
    } finally {
      setBusy(false)
      await queryClient.invalidateQueries({ queryKey: [ATTENDANCE_LIST_QUERY_KEY, id] })
    }
  }
  return (
    <div className="flex flex-col gap-1">
      <Button
        type="button"
        variant="outline"
        className="h-auto min-h-11 max-w-full self-start text-left whitespace-normal"
        disabled={busy}
        aria-describedby="club-attendance-remind-hint"
        onClick={() => void remind()}
        data-testid="club-attendance-remind"
      >
        {t('activities.club.attendance.remind.button')}
      </Button>
      <p id="club-attendance-remind-hint" className="text-muted-foreground text-xs">
        {t('activities.club.attendance.remind.hint')}
      </p>
      {ConfirmDialogElement}
    </div>
  )
}

function BackLink() {
  const t = useVocabularyT(useT())
  return (
    <Link href={CLUB_CALENDAR_HREF} className="text-primary inline-flex min-h-11 items-center text-sm underline">
      {t('activities.club.session.back')}
    </Link>
  )
}

function AttendanceSheet({ id, list, selfPersonId }: { id: string; list: AttendanceList; selfPersonId: string }) {
  const t = useVocabularyT(useT())
  const locale = useLocale()
  const router = useRouter()
  const queryClient = useQueryClient()
  const { confirm, ConfirmDialogElement } = useConfirmDialog()
  const [selections, setSelections] = React.useState<Selections>(() => new Map())
  const [busy, setBusy] = React.useState(false)
  const [announcement, setAnnouncement] = React.useState('')
  const [cancelling, setCancelling] = React.useState(false)
  // One close flow at a time: Ctrl/Cmd+Enter also confirms the open dialog, which must not start a second close.
  const closing = React.useRef(false)

  const { occurrence } = list
  const editable = list.checkOff === 'open'
  const current = (row: AttendanceRow): ActualValue | null =>
    selections.has(row.personId) ? (selections.get(row.personId) ?? null) : row.actual
  const changed = sheetEntries(list.rows, current, false)
  // The header's counter in the new look: the persons with a mark, chosen on this page or saved.
  const markedCount = list.rows.length - unmarkedPersonIds(list.rows, current).length
  const toFill = editable ? quickFill(list.declarationKind, list.rows, current) : []
  const fillsExpected = list.declarationKind === 'absence_only'
  // M-O2: the medical statuses of the listed people; the filter shows only once a status came back.
  const medicalStatuses = useMedicalStatuses(list.rows.map((row) => row.personId))
  const [notValidOnly, setNotValidOnly] = React.useState(false)
  const medicalFilterShown = medicalStatuses.size > 0
  const filtering = medicalFilterShown && notValidOnly
  const shownRows = filtering
    ? list.rows.filter((row) => {
        const item = medicalStatuses.get(row.personId)
        return item ? isMedicalNotValid(item.status) : false
      })
    : list.rows

  const succeed = (message: string) => {
    setAnnouncement(message)
    flash(message, 'success')
  }

  const fillDeclared = () => {
    setSelections((previous) => {
      const next = new Map(previous)
      for (const personId of toFill) next.set(personId, 'present')
      return next
    })
    succeed(
      t(fillsExpected ? 'activities.club.attendance.filledExpected' : 'activities.club.attendance.filledDeclared'),
    )
  }

  const save = async (complete: boolean) => {
    if (complete) {
      const unmarked = unmarkedPersonIds(list.rows, current).length
      const text = [
        t('activities.club.attendance.confirmCloseText'),
        unmarked > 0 ? t('activities.club.attendance.confirmCloseUnmarked', { count: unmarked }) : null,
        closesEarly(occurrence.endAt, new Date()) ? t('activities.club.attendance.confirmCloseEarly') : null,
        occurrence.coachName
          ? t('activities.club.attendance.confirmCloseCredit', { coach: occurrence.coachName })
          : t('activities.club.attendance.confirmCloseNoCoach'),
      ]
        .filter(Boolean)
        .join(' ')
      const confirmed = await confirm({
        title: t('activities.club.attendance.confirmClose'),
        text,
        confirmText: t('activities.club.attendance.close'),
        cancelText: t('activities.common.cancel'),
      })
      if (!confirmed) return
    }
    setBusy(true)
    let closed = false
    try {
      const saved = await saveAttendance(
        id,
        { entries: sheetEntries(list.rows, current, complete), ...(complete ? { complete: true } : {}) },
        t('activities.club.errors.saveAttendance'),
        occurrence.updatedAt,
      )
      // Saved: the answer is the refreshed list, so the page shows the server's values at once.
      if (saved) queryClient.setQueryData([ATTENDANCE_LIST_QUERY_KEY, id], { status: 'ok', list: saved })
      setSelections(new Map())
      closed = complete
      succeed(
        complete
          ? t('activities.club.flash.sessionClosedCount', { count: presentCount(saved?.rows ?? []) })
          : t('activities.club.flash.attendanceSaved'),
      )
    } catch (error: unknown) {
      // A save by someone else meanwhile: the shared conflict bar, then the refreshed list with the selections kept.
      if (!surfaceRecordConflict(error, t)) flash(errorText(error, t('activities.club.errors.saveAttendance')), 'error')
    } finally {
      setBusy(false)
      // After a conflict the list refetches with the newer version; the selections stay.
      await queryClient.invalidateQueries({ queryKey: [ATTENDANCE_LIST_QUERY_KEY, id] })
      await queryClient.invalidateQueries({ queryKey: [CALENDAR_QUERY_KEY] })
    }
    // A closed session: back to Today (README M-05 → M-02).
    if (closed) router.push(CLUB_HOME_HREF)
  }

  const close = async () => {
    if (closing.current) return
    closing.current = true
    try {
      await save(true)
    } finally {
      closing.current = false
    }
  }
  // The keyboard shortcut calls the latest close action without re-registering on every render.
  const closeRef = React.useRef(close)
  React.useEffect(() => {
    closeRef.current = close
  })
  React.useEffect(() => {
    if (!editable || busy) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (!isCloseShortcut(event) || closing.current) return
      event.preventDefault()
      void closeRef.current()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [editable, busy])
  // WCAG 2.2 SC 2.4.11 (#547): on a phone the sticky action bar covers the bottom of the viewport, so a row control
  // focused by Tab is scrolled into view above it. The bar's height follows the font size and the safe area, so it
  // is measured into `--attendance-actions-height` on the list rather than assumed.
  const listRef = React.useRef<HTMLElement>(null)
  const actionsRef = React.useRef<HTMLDivElement>(null)
  React.useEffect(() => {
    const bar = actionsRef.current
    const section = listRef.current
    if (!bar || !section || typeof ResizeObserver === 'undefined') return
    const measure = () => {
      section.style.setProperty('--attendance-actions-height', `${String(bar.offsetHeight)}px`)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(bar)
    return () => {
      observer.disconnect()
    }
  }, [editable])

  return (
    <>
      <BackLink />
      <div className="refresh:rounded-card refresh:border refresh:bg-card refresh:p-4 flex flex-col gap-2">
        <h1 className="text-2xl font-semibold" data-testid="club-attendance-title">
          {sessionTitle(occurrence.activityName ?? t('activities.club.session.untitled'), occurrence.groupName)}
        </h1>
        <p className="text-muted-foreground text-sm">
          {formatDayHeading(occurrence.occurrenceDate, locale)} ·{' '}
          {occurrence.gatheringAt ? (
            <span data-testid="club-attendance-gathering">
              {t('activities.gathering.at', {
                time: formatClockTime(new Date(occurrence.gatheringAt), locale, list.timeZone),
              })}{' '}
              ·{' '}
            </span>
          ) : null}
          {formatTimeRange(new Date(occurrence.startAt), new Date(occurrence.endAt), locale, list.timeZone)}
          {occurrence.placeName ? ` · ${occurrence.placeName}` : ''}
        </p>
        {list.rows.length > 0 ? (
          <p
            className="refresh:flex hidden items-baseline gap-2"
            data-testid="club-attendance-counter"
            data-marked={String(markedCount)}
          >
            <span className="font-heading text-3xl leading-none font-extrabold tabular-nums">
              {markedCount}/{list.rows.length}
            </span>
            <span className="text-muted-foreground text-sm">{t('activities.club.attendance.counter')}</span>
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <StatusTag status="neutral">{t(`activities.club.kind.${list.declarationKind}`)}</StatusTag>
          {occurrence.status !== 'planned' ? (
            <StatusTag status={occurrence.status === 'cancelled' ? 'canceled' : 'success'}>
              {t(`activities.occurrences.status.${occurrence.status}`)}
            </StatusTag>
          ) : null}
          {needsCoach(occurrence) ? (
            <span data-testid="club-attendance-needs-coach">
              <StatusTag status="neutral">{t('activities.club.session.needsCoach')}</StatusTag>
            </span>
          ) : null}
        </div>
        {/* E06-S13 #95: the assigned coach who cannot come reports it before the session starts. */}
        <div className="flex flex-wrap gap-2">
          <ReportAbsence
            occurrence={occurrence}
            selfPersonId={selfPersonId}
            label={[
              occurrence.activityName ?? t('activities.club.session.untitled'),
              `${formatDayHeading(occurrence.occurrenceDate, locale)} ${formatClockTime(new Date(occurrence.startAt), locale, list.timeZone)}`,
            ].join(', ')}
            onDone={async (message) => {
              if (message) succeed(message)
              await queryClient.invalidateQueries({ queryKey: [ATTENDANCE_LIST_QUERY_KEY, id] })
              await queryClient.invalidateQueries({ queryKey: [CALENDAR_QUERY_KEY] })
            }}
          />
        </div>
      </div>
      <p className="refresh:font-heading text-base font-semibold" data-testid="club-attendance-summary">
        {summaryLine(t, list.summary)}
      </p>
      {list.summary.excused ? (
        <p className="text-sm" data-testid="club-attendance-excused" data-count={String(list.summary.excused)}>
          {t('activities.absenceNotices.attendance.excusedCount', { count: String(list.summary.excused) })}
        </p>
      ) : null}
      {/* REQ-A07 (M-05): the deadline, and once it passed how many have not answered — listed first. */}
      {occurrence.confirmBy && occurrence.status === 'planned' && list.checkOff === 'not_started' ? (
        <p
          className="text-sm"
          data-testid="club-attendance-deadline"
          data-passed={occurrence.deadlinePassed ? 'true' : 'false'}
        >
          {occurrence.deadlinePassed
            ? t('activities.deadline.unansweredFirst', { count: list.unansweredCount ?? list.summary.unanswered })
            : t('activities.deadline.confirmBy', {
                at: formatDeadline(new Date(occurrence.confirmBy), locale, list.timeZone),
              })}
        </p>
      ) : null}
      <FamilyReminder id={id} list={list} onSent={succeed} />
      {occurrence.status === 'cancelled' ? (
        <Alert style="light" status="error" data-testid="club-attendance-cancelled">
          <p className="max-w-prose">
            {occurrence.cancelReason
              ? t('activities.occurrences.cancelled.reason', { reason: occurrence.cancelReason })
              : t('activities.occurrences.cancelled.title')}
          </p>
          {/* #2094 (P41): who can restore it; a coach cannot (owner decision 2026-12-28). #2128 (P53): only while the
              session has not ended (`closesEarly`), as the restore is refused after that. */}
          {closesEarly(occurrence.endAt, new Date()) ? (
            <p className="max-w-prose text-sm" data-testid="club-attendance-cancelled-recovery">
              {t('activities.club.recovery.cancelled')}
            </p>
          ) : null}
        </Alert>
      ) : null}
      {occurrence.status === 'done' ? (
        <Alert style="light" status="success" data-testid="club-attendance-done">
          <p className="max-w-prose">{t('activities.club.attendance.done')}</p>
          {/* #1582 (REQ-CS05, J-CS03): who led it — a substitute, for whom — and who closed the list, when. */}
          {occurrence.substituteForName ? (
            <p className="max-w-prose text-sm" data-testid="club-attendance-substitute-for">
              {t('activities.substitutions.forLine', {
                substitute: occurrence.coachName ?? '',
                coach: occurrence.substituteForName,
              })}
            </p>
          ) : null}
          <ClosedByLine closedBy={list.closedBy} timeZone={list.timeZone} className="max-w-prose text-sm" />
          {/* #2094 (P41): who can reopen it; a coach cannot (owner decision 2026-12-28). */}
          <p className="max-w-prose text-sm" data-testid="club-attendance-done-recovery">
            {t('activities.club.recovery.closed')}
          </p>
        </Alert>
      ) : null}
      {list.checkOff === 'not_started' ? (
        <Notice data-testid="club-attendance-not-started">
          <p className="max-w-prose">
            {t('activities.club.attendance.notStarted', {
              time: formatClockTime(new Date(list.checkOffOpensAt), locale, list.timeZone),
            })}
          </p>
        </Notice>
      ) : null}
      {/* Below `sm` the bar is sticky on the bottom navigation (`--member-nav-height`, #1266): a focused control keeps
          the bar's height + the navigation's height + 0.5 rem below it. */}
      <section
        ref={listRef}
        aria-labelledby="club-attendance-list"
        className="flex flex-col gap-3 max-sm:[&_button]:scroll-mb-[calc(var(--attendance-actions-height,0px)+var(--member-nav-height)+0.5rem)]"
      >
        <h2 id="club-attendance-list" className="text-lg font-semibold">
          {t('activities.club.attendance.list')}
        </h2>
        {list.rows.length === 0 ? (
          <div
            className="refresh:rounded-card refresh:border refresh:bg-card refresh:p-4 flex flex-col gap-2"
            data-testid="club-attendance-empty"
          >
            <p className="text-muted-foreground text-sm">{t('activities.club.attendance.empty')}</p>
            {seesRosterLink(list.actingRole) ? (
              <Link
                href={groupRosterHref(occurrence.groupId)}
                className="text-primary inline-flex min-h-11 items-center text-sm underline"
                data-testid="club-attendance-roster-link"
              >
                {t('activities.club.attendance.rosterLink')}
              </Link>
            ) : null}
          </div>
        ) : (
          <>
            {/* #1464: the quick fill sits above the list, so the sticky bar holds only "Save" and "Close" on one row. */}
            {editable ? (
              <div className="flex flex-col gap-1">
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11 self-start"
                  disabled={busy || toFill.length === 0}
                  aria-describedby={toFill.length === 0 ? 'club-attendance-fill-nothing' : undefined}
                  onClick={fillDeclared}
                  data-testid="club-attendance-fill-declared"
                  data-kind={list.declarationKind}
                >
                  {t(
                    fillsExpected
                      ? 'activities.club.attendance.fillExpected'
                      : 'activities.club.attendance.fillDeclared',
                  )}
                </Button>
                {toFill.length === 0 ? (
                  <p
                    id="club-attendance-fill-nothing"
                    className="text-muted-foreground text-xs"
                    data-testid="club-attendance-fill-nothing"
                  >
                    {t(`activities.club.attendance.fillNothing.${list.declarationKind}`)}
                  </p>
                ) : null}
              </div>
            ) : null}
            {medicalFilterShown ? (
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={notValidOnly ? 'default' : 'outline'}
                  className="min-h-11 rounded-full"
                  aria-pressed={notValidOnly}
                  aria-describedby="club-attendance-medical-filter-hint"
                  data-testid="club-attendance-medical-filter"
                  onClick={() => {
                    setNotValidOnly(!notValidOnly)
                  }}
                >
                  {t('activities.club.medical.filter')}
                </Button>
                {/* #1803: the toggle is a filter, not a status that needs action; say what it shows. */}
                <p
                  id="club-attendance-medical-filter-hint"
                  className="text-muted-foreground text-xs"
                  data-testid="club-attendance-medical-filter-hint"
                >
                  {t('activities.club.medical.filterHint')}
                </p>
              </div>
            ) : null}
            {shownRows.length === 0 ? (
              <p className="text-muted-foreground text-sm" data-testid="club-attendance-medical-filter-empty">
                {t('activities.club.medical.filterEmpty')}
              </p>
            ) : (
              <ul className="refresh:gap-0 refresh:overflow-hidden refresh:rounded-card refresh:border refresh:bg-card flex flex-col gap-2">
                {shownRows.map((row) => (
                  <AttendanceRowItem
                    key={row.personId}
                    row={row}
                    occurrenceId={occurrence.id}
                    mayReport={occurrence.status === 'planned' && list.checkOff === 'not_started'}
                    editable={editable}
                    selected={current(row)}
                    busy={busy}
                    medical={medicalStatuses.get(row.personId) ?? null}
                    onSelect={(personId, actual) => {
                      setSelections((previous) => new Map(previous).set(personId, actual))
                    }}
                  />
                ))}
              </ul>
            )}
          </>
        )}
        <p className="sr-only" aria-live="polite" data-testid="club-attendance-announcement">
          {announcement}
        </p>
      </section>
      <InjectionSpot
        spotId={ATTENDANCE_EXTRA_SPOT}
        context={{
          occurrence: {
            id: occurrence.id,
            groupId: occurrence.groupId,
            status: occurrence.status,
            occurrenceDate: occurrence.occurrenceDate,
            startAt: occurrence.startAt,
            endAt: occurrence.endAt,
          },
          actingRole: list.actingRole,
          timeZone: list.timeZone,
        }}
      />
      {editable ? (
        // On a phone the actions stay in view above the fixed bottom navigation (README M-05 "bottom action bar"), as
        // two equal buttons on one row (#1464).
        <div
          ref={actionsRef}
          className="bg-background refresh:bg-card refresh:sm:bg-transparent sticky bottom-(--member-nav-height) z-30 -mx-4 grid grid-cols-2 gap-2 border-t px-4 py-3 sm:static sm:mx-0 sm:flex sm:border-0 sm:p-0"
          data-testid="club-attendance-actions"
        >
          <Button
            type="button"
            variant="outline"
            className="refresh:font-heading refresh:font-bold min-h-11"
            disabled={busy || changed.length === 0}
            onClick={() => void save(false)}
            data-testid="club-attendance-save"
          >
            {t('activities.club.attendance.save')}
          </Button>
          <Button
            type="button"
            className="refresh:font-heading refresh:font-bold min-h-11"
            disabled={busy}
            onClick={() => void close()}
            aria-keyshortcuts="Control+Enter Meta+Enter"
            data-testid="club-attendance-close"
          >
            {t('activities.club.attendance.close')}
          </Button>
        </div>
      ) : null}
      {occurrence.status === 'planned' && list.mayCancel ? (
        <div className="flex flex-col gap-2" data-testid="club-attendance-cancel-section">
          <Button
            type="button"
            variant="outline"
            className="min-h-11 self-start"
            disabled={busy}
            aria-describedby="club-attendance-cancel-hint"
            data-testid="club-session-cancel"
            data-after-end={hasEnded(occurrence) ? 'true' : undefined}
            onClick={() => {
              setCancelling(true)
            }}
          >
            {t(hasEnded(occurrence) ? 'activities.club.session.notHeld' : 'activities.club.session.cancel')}
          </Button>
          <p id="club-attendance-cancel-hint" className="text-muted-foreground text-xs">
            {t(hasEnded(occurrence) ? 'activities.club.session.notHeldHint' : 'activities.club.session.cancelHint')}
          </p>
          <CancelSessionDialog
            occurrence={occurrence}
            open={cancelling}
            onOpenChange={setCancelling}
            onDone={async (message) => {
              if (message) succeed(message)
              await queryClient.invalidateQueries({ queryKey: [ATTENDANCE_LIST_QUERY_KEY, id] })
              await queryClient.invalidateQueries({ queryKey: [CALENDAR_QUERY_KEY] })
            }}
          />
        </div>
      ) : null}
      {list.actingRole === 'coach' && occurrence.status !== 'cancelled' ? (
        <GuardianContacts source={{ kind: 'occurrence', id: occurrence.id }} />
      ) : null}
      {ConfirmDialogElement}
    </>
  )
}

export function ClubAttendancePage({ id }: { id: string }) {
  return (
    <ActivitiesClubFrame>{(profile) => <Attendance id={id} selfPersonId={profile.person.id} />}</ActivitiesClubFrame>
  )
}
