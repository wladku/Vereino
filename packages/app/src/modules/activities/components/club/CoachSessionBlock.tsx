'use client'
// "Running the session" on `/club/occurrences/[id]` (README M-04, flow F-05; club spec REQ-007, REQ-009; E06-S15 #97):
// the coach of the session's group, or its assigned coach, sees the declaration summary and a "Needs a coach" marker,
// opens the attendance list (M-05) and cancels a planned session from the phone with a reason of 3–200 characters.
// The cancellation sends the session's lock token; the toast names how many people were told (in the app and by
// e-mail, J-003). The assigned coach also reports an absence here before the session starts (E06-S13 #95), and a
// substitute sees whom they stand in for. Authorization stays on the routes: the block renders only after `as=coach`
// answered the session. The cancel dialog is shared with the attendance list M-05 (#139); a coach's cancellation also
// tells the section's coordinators, server-side. Where the club setting `coach_may_cancel` is off (#199), the read
// says `mayCancel: false` and "Cancel session" is not offered, so the coach only reports an absence. E10-S07 (#272;
// REQ-A13…REQ-A15): a coach or assistant of the group takes a session without a coach ("Take the session"); "Message
// the group" opens the member composer addressed to the session; a started match or sparring takes its score; the
// substitution history closes the block. E10-S08 (#273, REQ-A10): the block is shown to whoever may act — the section's
// coordinator reads the session as `as=coordinator` — and follows the read's `may*` flags: "Assign substitute" or
// "Change coach" opens a bottom sheet (the panel dialog's picker), "Edit time or place" opens the edit form in the same
// perspective; the buttons are full width with 44 px targets, "Cancel session" last; each action ends with a toast.
// Training outlines and medical expiry spec M-O3 (#682): a match, sparring or tournament lists its squad with the
// medical certificate chips and warns about the players without a valid one, blocking nothing (Q-O05).
// Coach substitutions spec phase 2 (#1582; REQ-CS05, REQ-CS06, J-CS03): a closed session names who closed it and when,
// and the section's coordinator or the club administrator corrects its coach ("Correct coach", a bottom sheet with a
// required reason) while its month is the club's current or previous one (`mayCorrectCoach`). The history shows each
// entry's reason, as the panel's record does (#1607). A planned session whose end has passed is settled as not held
// (#1948): "The session did not take place", with its own hint and confirmation and without a notice; the server
// decides by the session's end whether anyone is told.
import * as React from 'react'
import Link from 'next/link'
import { surfaceRecordConflict } from '@open-mercato/ui/backend/conflicts'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { Button } from '@open-mercato/ui/primitives/button'
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@open-mercato/ui/primitives/dialog'
import { Label } from '@open-mercato/ui/primitives/label'
import { Textarea } from '@open-mercato/ui/primitives/textarea'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { CANCEL_REASON_LIMITS, cancelReasonProblem, cancelledAfterEnd, needsCoach } from '../../lib/activities-rules'
import { errorCodeOf } from '@vereino/core'
import { ScoreForm } from '../ScoreForm'
import { showsResults } from '../../lib/competition-results'
import { CompetitionResultsCard } from './CompetitionResultsCard'
import { AssignCoachSheet } from './AssignCoachSheet'
import { ClosedByLine } from '../ClosedByLine'
import { MatchSquad, SQUAD_ACTIVITY_TYPES } from './MatchSquad'
import { CoverRequestBlock } from './CoverRequestBlock'
import { ReportAbsence } from './ReportAbsence'
import { SessionAbsentNames } from './SessionAbsentNames'
import {
  attendanceHref,
  cancelSession,
  composeForSessionHref,
  errorText,
  sessionEditHref,
  summaryLine,
  takeOverSession,
  type CalendarEntry,
  type SubstitutionHistoryEntry,
} from './club-client'
import { StatusTag, useVocabularyT } from '@vereino/ui'
import { DialogContent } from '@/components/ui/dialog'

/** One line of the substitution history: "17.11.2026, 20:14 — Marek N. reported an absence" (M-04). */
function HistoryLine({ entry, timeZone }: { entry: SubstitutionHistoryEntry; timeZone: string }) {
  const t = useVocabularyT(useT())
  const locale = useLocale()
  const when = new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'short', timeZone }).format(
    new Date(entry.createdAt),
  )
  const empty = t('activities.common.empty')
  let text: string
  if (entry.kind === 'absence_reported') {
    text = t('activities.club.session.history.absence', { name: entry.previousCoachName ?? empty })
  } else if (entry.kind === 'coach_corrected') {
    text = t('activities.club.session.history.corrected', {
      next: entry.newCoachName ?? empty,
      prev: entry.previousCoachName ?? empty,
    })
  } else {
    text = entry.previousCoachName
      ? t('activities.club.session.history.substitute', {
          next: entry.newCoachName ?? empty,
          prev: entry.previousCoachName,
        })
      : t('activities.club.session.history.assigned', { next: entry.newCoachName ?? empty })
  }
  return (
    <li className="flex flex-col gap-0.5 text-sm" data-testid="club-session-history-entry" data-kind={entry.kind}>
      <span>
        <time dateTime={entry.createdAt} className="text-muted-foreground">
          {when}
        </time>{' '}
        — {text}
      </span>
      {/* #1607: the reason, as on the panel's record; the history is read only as the coach or the coordinator. */}
      {entry.reason ? (
        <span
          className="text-muted-foreground text-xs break-words whitespace-pre-wrap"
          data-testid="club-session-history-reason"
        >
          {t('activities.substitutions.history.reason', { reason: entry.reason })}
        </span>
      ) : null}
    </li>
  )
}

/**
 * The session a cancellation targets: its id, the version the page showed (the lock token) and its end, which picks
 * the wording of a session that has already ended (#1948).
 */
export type CancellableSession = { id: string; updatedAt: string; endAt?: string | null }

/** Whether the session has ended now, so cancelling it records that it did not take place (#1948). */
export function hasEnded(occurrence: { endAt?: string | null }): boolean {
  return occurrence.endAt ? cancelledAfterEnd(occurrence.endAt, new Date()) : false
}

export function CancelSessionDialog({
  occurrence,
  open,
  onOpenChange,
  onDone,
}: {
  occurrence: CancellableSession
  open: boolean
  onOpenChange: (open: boolean) => void
  onDone: (message: string) => Promise<void>
}) {
  const t = useVocabularyT(useT())
  const reasonId = React.useId()
  const problemId = React.useId()
  const [reason, setReason] = React.useState('')
  const [pending, setPending] = React.useState(false)
  const [problem, setProblem] = React.useState<string | null>(null)
  const ended = hasEnded(occurrence)

  const submit = async () => {
    const invalid = cancelReasonProblem(reason)
    if (invalid) {
      setProblem(t(`activities.club.cancel.${invalid === 'too_short' ? 'tooShort' : 'tooLong'}`, CANCEL_REASON_LIMITS))
      return
    }
    setPending(true)
    setProblem(null)
    try {
      const { notified, afterEnd } = await cancelSession(
        occurrence.id,
        reason.trim(),
        t('activities.occurrences.errors.cancel'),
        occurrence.updatedAt,
      )
      close(false)
      await onDone(afterEnd ? t('activities.club.notHeld.done') : t('activities.club.cancel.done', { count: notified }))
    } catch (error: unknown) {
      if (surfaceRecordConflict(error, t, { onRefresh: () => void onDone('') })) {
        close(false)
      } else if (errorCodeOf(error) === 'invalid_transition') {
        flash(errorText(error, t('activities.occurrences.errors.cancel')), 'error')
        close(false)
        await onDone('')
      } else {
        setProblem(errorText(error, t('activities.occurrences.errors.cancel')))
      }
    } finally {
      setPending(false)
    }
  }

  const close = (next: boolean) => {
    // A dialog opened again starts empty, without the previous attempt's message.
    if (!next) {
      setReason('')
      setProblem(null)
    }
    onOpenChange(next)
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent closeAriaLabel={t('activities.common.close')}>
        <DialogHeader>
          <DialogTitle>
            {t(ended ? 'activities.club.notHeld.title' : 'activities.occurrences.cancel.title')}
          </DialogTitle>
          <DialogDescription>
            {t(ended ? 'activities.club.notHeld.warning' : 'activities.club.cancel.warning')}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2">
          <Label htmlFor={reasonId}>{t('activities.occurrences.cancel.reason')}</Label>
          <Textarea
            id={reasonId}
            data-testid="club-session-cancel-reason"
            required
            aria-required
            aria-invalid={problem ? true : undefined}
            aria-describedby={problem ? problemId : undefined}
            maxLength={CANCEL_REASON_LIMITS.max}
            rows={3}
            value={reason}
            disabled={pending}
            onChange={(event) => {
              setReason(event.target.value)
            }}
          />
          <p className="text-muted-foreground text-xs">{t('activities.club.cancel.limits', CANCEL_REASON_LIMITS)}</p>
          {problem ? (
            <p
              id={problemId}
              className="text-destructive text-sm"
              role="alert"
              data-testid="club-session-cancel-problem"
            >
              {problem}
            </p>
          ) : null}
        </div>
        <DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={pending}
            onClick={() => {
              close(false)
            }}
          >
            {t('activities.common.back')}
          </Button>
          <Button
            type="button"
            variant="destructive-solid"
            className="min-h-11"
            data-testid="club-session-cancel-confirm"
            disabled={pending}
            onClick={() => {
              void submit()
            }}
          >
            {t(ended ? 'activities.club.notHeld.confirm' : 'activities.occurrences.cancel.confirm')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function CoachSessionBlock({
  entry,
  as = 'coach',
  selfPersonId,
  absenceLabel,
  onCancelled,
  timeZone,
}: {
  entry: CalendarEntry
  /** The perspective the session was read in: the coach's or the section coordinator's (#273). */
  as?: 'coach' | 'coordinator'
  /** The signed-in member's person: "Report absence" is for the session's assigned coach only. */
  selfPersonId: string | null
  /** "{activity}, {date} {time}" for the absence dialog. */
  absenceLabel: string
  /** Called with the success message of a cancellation or an absence (empty when only a refresh is needed). */
  onCancelled: (message: string) => Promise<void>
  /** The club's time zone, for the history's times. */
  timeZone: string
}) {
  const t = useVocabularyT(useT())
  const [cancelling, setCancelling] = React.useState(false)
  const [takingOver, setTakingOver] = React.useState(false)
  const [assigning, setAssigning] = React.useState(false)
  const [correcting, setCorrecting] = React.useState(false)
  const { occurrence } = entry
  const cancellable = occurrence.status === 'planned' && entry.mayCancel !== false
  const ended = hasEnded(occurrence)
  const history = entry.substitutions ?? []
  const fullWidth = 'min-h-11 w-full'
  const assignable = entry.mayAssign === true && occurrence.status === 'planned'
  const assignKey = occurrence.coachPersonId ? 'changeCoach' : 'assignSubstitute'
  const correctable = entry.mayCorrectCoach === true && occurrence.status === 'done'

  const takeOver = async () => {
    setTakingOver(true)
    try {
      await takeOverSession(occurrence.id, t('activities.club.session.takeOverFailed'))
      await onCancelled(t('activities.club.session.takenOver'))
    } catch (error: unknown) {
      // Someone was faster (409 `occurrence_has_coach`) or the caller is busy then: say so and show the new state.
      flash(errorText(error, t('activities.club.session.takeOverFailed')), 'error')
      await onCancelled('')
    } finally {
      setTakingOver(false)
    }
  }
  return (
    <section
      aria-labelledby="club-session-coach"
      className="bg-card flex flex-col gap-3 rounded-lg border p-4"
      data-testid="club-session-coach"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="club-session-coach" className="text-lg font-semibold">
          {t('activities.club.session.running')}
        </h2>
        {needsCoach(occurrence) ? (
          <span data-testid="club-session-needs-coach">
            <StatusTag status="warning">{t('activities.club.session.needsCoach')}</StatusTag>
          </span>
        ) : null}
      </div>
      {occurrence.substituteForName ? (
        <p className="text-muted-foreground text-sm" data-testid="club-session-substitute-for">
          {t('activities.substitutions.forLine', {
            substitute: occurrence.coachName ?? '',
            coach: occurrence.substituteForName,
          })}
        </p>
      ) : null}
      <ClosedByLine closedBy={entry.closedBy} timeZone={timeZone} />
      {entry.summary ? (
        <p className="text-sm" data-testid="club-session-summary">
          {summaryLine(t, entry.summary)}
        </p>
      ) : null}
      {/* #1469: who is absent, with the notice's category, before the coach opens the list. */}
      {entry.summary && occurrence.status !== 'cancelled' ? (
        <SessionAbsentNames occurrenceId={occurrence.id} summary={entry.summary} />
      ) : null}
      <div className="flex flex-col gap-2" data-testid="club-session-actions">
        {/* REQ-A14 (J-A04 step 4): a coach or assistant of the group takes the session without a coach. */}
        {entry.mayTakeOver === true ? (
          <Button
            type="button"
            className={fullWidth}
            disabled={takingOver}
            data-testid="club-session-take-over"
            onClick={() => {
              void takeOver()
            }}
          >
            {t('activities.club.session.takeOver')}
          </Button>
        ) : null}
        {occurrence.status !== 'cancelled' ? (
          <Button asChild className={fullWidth}>
            <Link href={attendanceHref(occurrence.id)} data-testid="club-session-attendance">
              {t('activities.club.session.attendanceList')}
            </Link>
          </Button>
        ) : null}
        {/* REQ-A10 (J-A04 step 2): the coordinator or the administrator assigns a substitute or changes the coach. */}
        {assignable ? (
          <Button
            type="button"
            variant="outline"
            className={fullWidth}
            data-testid="club-session-assign"
            onClick={() => {
              setAssigning(true)
            }}
          >
            {t(`activities.club.session.${assignKey}`)}
          </Button>
        ) : null}
        {/* #1582 (REQ-CS06, J-CS03): the coordinator or the administrator records who really led the closed session. */}
        {correctable ? (
          <Button
            type="button"
            variant="outline"
            className={fullWidth}
            data-testid="club-session-correct-coach"
            onClick={() => {
              setCorrecting(true)
            }}
          >
            {t('activities.club.session.correctCoach')}
          </Button>
        ) : null}
        {/* DD-A05 (#270): a coach edits the session of their own one-off event; the coordinator any planned session of
            the section (#273). The read says whether the caller may. */}
        {entry.mayEdit === true && occurrence.status === 'planned' ? (
          <Button asChild variant="outline" className={fullWidth}>
            <Link href={sessionEditHref(occurrence.id, as)} data-testid="club-session-edit">
              {t('activities.club.session.edit')}
            </Link>
          </Button>
        ) : null}
        {/* REQ-A13: the composer addressed to the session's audience (the group's participants and their guardians). */}
        {occurrence.status !== 'cancelled' ? (
          <Button asChild variant="outline" className={fullWidth}>
            <Link href={composeForSessionHref(occurrence.id)} data-testid="club-session-message-group">
              {t('activities.club.session.messageGroup')}
            </Link>
          </Button>
        ) : null}
        {/* #1581 (DD-CS02): "Ask for cover" is the planned path; "Report absence" stays for "I can't and I'm not looking". */}
        <CoverRequestBlock
          occurrence={occurrence}
          selfPersonId={selfPersonId}
          label={absenceLabel}
          onDone={onCancelled}
        />
        <ReportAbsence occurrence={occurrence} selfPersonId={selfPersonId} label={absenceLabel} onDone={onCancelled} />
        {cancellable ? (
          <Button
            type="button"
            variant="outline"
            className={fullWidth}
            data-testid="club-session-cancel"
            data-after-end={ended ? 'true' : undefined}
            aria-describedby="club-session-cancel-hint"
            onClick={() => {
              setCancelling(true)
            }}
          >
            {t(ended ? 'activities.club.session.notHeld' : 'activities.club.session.cancel')}
          </Button>
        ) : null}
      </div>
      {cancellable ? (
        <p id="club-session-cancel-hint" className="text-muted-foreground text-xs">
          {t(ended ? 'activities.club.session.notHeldHint' : 'activities.club.session.cancelHint')}
        </p>
      ) : null}
      {/* M-O3: the squad of a match, sparring or tournament with the medical chips; a warning, never a block. */}
      {occurrence.status !== 'cancelled' &&
      occurrence.activityType &&
      SQUAD_ACTIVITY_TYPES.has(occurrence.activityType) ? (
        <MatchSquad occurrenceId={occurrence.id} />
      ) : null}
      {/* REQ-A15: the score of a started match or sparring, also after the session is closed. */}
      {entry.mayScore === true ? (
        <section aria-labelledby="club-session-score-title" className="flex flex-col gap-2 border-t pt-3">
          <h3 id="club-session-score-title" className="font-semibold">
            {t('activities.score.title')}
          </h3>
          <ScoreForm
            key={occurrence.updatedAt}
            occurrenceId={occurrence.id}
            updatedAt={occurrence.updatedAt}
            score={occurrence.score ?? null}
            isAway={occurrence.isAway === true}
            onSaved={onCancelled}
          />
        </section>
      ) : null}
      {/* Any-discipline spec REQ-AD08 (#1503): the participants' results of a competition, once it started. */}
      {occurrence.activityType === 'competition' && occurrence.status !== 'cancelled' ? (
        <section aria-labelledby="club-session-results-title" className="flex flex-col gap-2 border-t pt-3">
          <h3 id="club-session-results-title" className="font-semibold">
            {t('activities.results.title')}
          </h3>
          {showsResults(occurrence.activityType, occurrence, new Date()) ? (
            <CompetitionResultsCard key={occurrence.updatedAt} occurrenceId={occurrence.id} onSaved={onCancelled} />
          ) : (
            <p className="text-muted-foreground text-sm" data-testid="results-before-start">
              {t('activities.results.beforeStart')}
            </p>
          )}
        </section>
      ) : null}
      {history.length > 0 ? (
        <section aria-labelledby="club-session-history-title" className="flex flex-col gap-2 border-t pt-3">
          <h3 id="club-session-history-title" className="font-semibold">
            {t('activities.club.session.history.title')}
          </h3>
          <ul className="flex flex-col gap-1" data-testid="club-session-history">
            {history.map((item) => (
              <HistoryLine key={item.id} entry={item} timeZone={timeZone} />
            ))}
          </ul>
        </section>
      ) : null}
      <CancelSessionDialog
        occurrence={occurrence}
        open={cancelling}
        onOpenChange={setCancelling}
        onDone={onCancelled}
      />
      {assignable ? (
        <AssignCoachSheet
          occurrence={occurrence}
          title={t(`activities.club.session.${assignKey}Title`, { session: absenceLabel })}
          open={assigning}
          onOpenChange={setAssigning}
          onDone={() => onCancelled('')}
        />
      ) : null}
      {correctable ? (
        <AssignCoachSheet
          mode="correct"
          occurrence={occurrence}
          title={t('activities.club.session.correctCoachTitle', { session: absenceLabel })}
          open={correcting}
          onOpenChange={setCorrecting}
          onDone={() => onCancelled('')}
        />
      ) : null}
    </section>
  )
}
