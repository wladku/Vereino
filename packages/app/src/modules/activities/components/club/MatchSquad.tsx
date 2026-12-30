'use client'
// The match call-up in the coach block of `/club/occurrences/[id]` (match call-up spec *UI and Interaction Contracts*,
// J-SQ01, REQ-SQ01; phase 1, #1927; formerly the derived squad of #682): for a match, a sparring or a tournament, a
// checklist of the group's participants on the session's date — the attendance list's rows with `onRoster: true`, one
// cache entry with the M-05 page — each with their declaration and, for a reader with `people.medical.view`, the
// medical certificate chip (M-O3). "Select all who said yes" ticks every "yes"; "Send call-up" / "Update call-up"
// replaces the squad against its version. A 409 reloads the current squad and says who changed it; a 422 lists the
// problem in `ErrorSummary` and refreshes the list; after the start the picker is read-only. The medical read is
// optional: the picker never waits for it. The squad read is wrapped so a 403 renders nothing, never a toast.
// "Copy the last call-up" (phase 3a, REQ-SQ07; #2057) replaces the ticks with the group's last sent squad, leaving out
// who is no longer in the group on this date and saying so; it sends nothing until the coach sends.
import * as React from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Alert } from '@open-mercato/ui/primitives/alert'
import { Button } from '@open-mercato/ui/primitives/button'
import { Checkbox } from '@open-mercato/ui/primitives/checkbox'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import {
  ErrorSummary,
  FIELD_GROUP_ATTRIBUTE,
  FieldErrorMessage,
  fieldProblemProps,
  focusFirstProblem,
  MedicalStatusTag,
  notValidPersonIds,
  useVocabularyT,
  type FieldProblem,
} from '@vereino/ui'
import { SQUAD_ACTIVITY_TYPES as SQUAD_TYPES, sameMembers } from '../../lib/squads'
import {
  ATTENDANCE_LIST_QUERY_KEY,
  SQUAD_QUERY_KEY,
  sendSquad,
  useAttendanceList,
  useSquad,
  type AttendanceRow,
  type SquadLoad,
  type SquadView,
} from './club-client'
import { useMedicalLabels, useMedicalStatuses } from './useMedicalStatuses'

/** The activity types played with a squad (Q-SQ05). */
export const SQUAD_ACTIVITY_TYPES: ReadonlySet<string> = new Set(SQUAD_TYPES)

const NO_ROWS: readonly AttendanceRow[] = []
const LIST_FIELD_ID = 'club-session-squad-players'

function playerName(row: AttendanceRow, fallback: string): string {
  return [row.firstName, row.lastName].filter(Boolean).join(' ') || fallback
}

function byName(a: AttendanceRow, b: AttendanceRow): number {
  return (a.lastName ?? '').localeCompare(b.lastName ?? '') || (a.firstName ?? '').localeCompare(b.firstName ?? '')
}

type Notice = { kind: 'conflict'; squad: SquadView | null } | { kind: 'error' } | null
type Copied = { count: number; leftOut: number; startAt: string } | null

export function MatchSquad({ occurrenceId }: { occurrenceId: string }) {
  const t = useVocabularyT(useT())
  const locale = useLocale()
  const queryClient = useQueryClient()
  const { labels, formatDate } = useMedicalLabels()
  const list = useAttendanceList(occurrenceId)
  const squadQuery = useSquad(occurrenceId)
  const loaded = list.data?.status === 'ok' ? list.data.list : null
  const rows = React.useMemo(
    () => (loaded ? loaded.rows.filter((row) => row.onRoster).sort(byName) : NO_ROWS),
    [loaded],
  )
  const statuses = useMedicalStatuses(rows.map((row) => row.personId))
  const read = squadQuery.data?.status === 'ok' ? squadQuery.data.read : null
  const saved = React.useMemo(() => read?.squad?.personIds ?? [], [read])
  const [selected, setSelected] = React.useState<Set<string>>(() => new Set(saved))
  const [busy, setBusy] = React.useState(false)
  const [notice, setNotice] = React.useState<Notice>(null)
  const [problems, setProblems] = React.useState<FieldProblem[]>([])
  const [announcement, setAnnouncement] = React.useState('')
  const [copied, setCopied] = React.useState<Copied>(null)
  const statusRef = React.useRef<HTMLParagraphElement>(null)
  const version = read?.squad?.updatedAt ?? null

  // A newly loaded squad (a send, a reload after a conflict) resets the ticks to it.
  const [seenVersion, setSeenVersion] = React.useState(version)
  if (seenVersion !== version) {
    setSeenVersion(version)
    setSelected(new Set(saved))
    setCopied(null)
  }

  if (squadQuery.data && squadQuery.data.status !== 'ok') return null
  if (list.data && list.data.status !== 'ok') return null
  const titleId = 'club-session-squad-title'
  if (!loaded || !read) {
    return (
      <section
        aria-labelledby={titleId}
        aria-busy="true"
        className="flex flex-col gap-2 border-t pt-3"
        data-testid="club-session-squad"
      >
        <h3 id={titleId} className="font-semibold">
          {t('activities.club.squad.title')}
        </h3>
        <p className="text-muted-foreground text-sm">
          {list.isError || squadQuery.isError
            ? t('activities.club.squad.loadError')
            : t('activities.club.squad.loading')}
        </p>
      </section>
    )
  }
  if (!read.allowed) return null

  const timeZone = loaded.timeZone
  const formatWhen = (at: string) =>
    new Intl.DateTimeFormat(locale, { weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone }).format(
      new Date(at),
    )
  const empty = t('activities.common.empty')
  const chosen = rows.filter((row) => selected.has(row.personId))
  const notValid = new Set(
    notValidPersonIds(
      chosen.map((row) => row.personId),
      statuses,
    ),
  )
  const notValidNames = chosen.filter((row) => notValid.has(row.personId)).map((row) => playerName(row, empty))
  const closed = read.closed
  const unchanged = read.squad !== null && sameMembers(saved, [...selected])
  const canSend = !closed && !busy && selected.size > 0 && !unchanged
  const yesIds = rows.filter((row) => row.declared === 'yes').map((row) => row.personId)
  const lastSquad = closed ? null : read.lastSquad
  const formatDay = (at: string) =>
    new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short', timeZone }).format(new Date(at))

  const copyLast = () => {
    if (!lastSquad) return
    const candidates = new Set(rows.map((row) => row.personId))
    const personIds = lastSquad.personIds.filter((id) => candidates.has(id))
    setSelected(new Set(personIds))
    setCopied({
      count: personIds.length,
      leftOut: lastSquad.leftOut + lastSquad.personIds.length - personIds.length,
      startAt: lastSquad.startAt,
    })
    if (problems.length > 0) setProblems([])
  }

  const toggle = (personId: string, next: boolean) => {
    setSelected((current) => {
      const copy = new Set(current)
      if (next) copy.add(personId)
      else copy.delete(personId)
      return copy
    })
    if (problems.length > 0) setProblems([])
  }

  const send = async () => {
    setBusy(true)
    setNotice(null)
    setProblems([])
    try {
      const outcome = await sendSquad(occurrenceId, [...selected], version)
      if (outcome.status === 'ok') {
        const next: SquadLoad = { status: 'ok', read: outcome.read }
        queryClient.setQueryData([SQUAD_QUERY_KEY, occurrenceId], () => next)
        setAnnouncement(
          t('activities.club.squad.sentAnnouncement', { count: outcome.read.squad?.personIds.length ?? 0 }),
        )
        statusRef.current?.focus()
        return
      }
      if (outcome.status === 'conflict') {
        setNotice({ kind: 'conflict', squad: outcome.squad })
        await queryClient.invalidateQueries({ queryKey: [SQUAD_QUERY_KEY, occurrenceId] })
        return
      }
      if (outcome.status === 'closed') {
        await queryClient.invalidateQueries({ queryKey: [SQUAD_QUERY_KEY, occurrenceId] })
        return
      }
      if (outcome.status === 'problem') {
        const found = [{ fieldId: LIST_FIELD_ID, message: outcome.message || t('activities.club.squad.error') }]
        setProblems(found)
        focusFirstProblem(found)
        await queryClient.invalidateQueries({ queryKey: [ATTENDANCE_LIST_QUERY_KEY, occurrenceId] })
        return
      }
      setNotice({ kind: 'error' })
    } catch {
      setNotice({ kind: 'error' })
    } finally {
      setBusy(false)
    }
  }

  const sentLine = read.squad
    ? read.squad.sentBy.name
      ? t('activities.club.squad.sentBy', {
          when: formatWhen(read.squad.sentAt),
          name: read.squad.sentBy.name,
          count: read.squad.personIds.length,
        })
      : t('activities.club.squad.sent', { when: formatWhen(read.squad.sentAt), count: read.squad.personIds.length })
    : t('activities.club.squad.notSent')

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-3 border-t pt-3" data-testid="club-session-squad">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id={titleId} className="font-semibold">
          {t('activities.club.squad.title')}
        </h3>
        <p
          ref={statusRef}
          tabIndex={-1}
          className="text-muted-foreground text-sm"
          data-testid="club-session-squad-status"
          data-sent={read.squad ? 'true' : 'false'}
        >
          {sentLine}
        </p>
      </div>
      <p className="sr-only" aria-live="polite" data-testid="club-session-squad-announcement">
        {announcement}
      </p>
      {notice?.kind === 'conflict' ? (
        <Alert style="light" status="warning" data-testid="club-session-squad-conflict">
          <p className="max-w-prose">
            {notice.squad?.sentBy.name
              ? t('activities.club.squad.conflict', {
                  name: notice.squad.sentBy.name,
                  time: formatWhen(notice.squad.sentAt),
                })
              : t('activities.club.squad.conflictUnknown')}
          </p>
        </Alert>
      ) : null}
      {notice?.kind === 'error' ? (
        <Alert style="light" status="error" data-testid="club-session-squad-error">
          <p className="max-w-prose">{t('activities.club.squad.error')}</p>
        </Alert>
      ) : null}
      <ErrorSummary
        title={t('activities.club.squad.errorTitle')}
        problems={problems}
        data-testid="club-session-squad-problems"
      />
      {closed ? (
        <p className="text-muted-foreground text-sm" data-testid="club-session-squad-closed">
          {t('activities.club.squad.closed')}
        </p>
      ) : null}
      {notValidNames.length > 0 ? (
        <Alert
          style="light"
          status="warning"
          data-testid="club-session-medical-warning"
          data-count={notValidNames.length}
        >
          <p className="max-w-prose">
            {t('activities.club.medical.squad.warning', {
              count: notValidNames.length,
              names: notValidNames.join(', '),
            })}
          </p>
        </Alert>
      ) : null}
      {rows.length === 0 ? (
        <p className="text-muted-foreground text-sm" data-testid="club-session-squad-empty">
          {t('activities.club.squad.empty')}
        </p>
      ) : (
        <>
          {lastSquad || (!closed && yesIds.length > 0) ? (
            <div className="flex flex-wrap gap-2">
              {lastSquad ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  data-testid="club-session-squad-copy-last"
                  onClick={copyLast}
                >
                  {t('activities.club.squad.copyLast', { date: formatDay(lastSquad.startAt) })}
                </Button>
              ) : null}
              {!closed && yesIds.length > 0 ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  data-testid="club-session-squad-select-yes"
                  onClick={() => {
                    setSelected((current) => new Set([...current, ...yesIds]))
                    if (problems.length > 0) setProblems([])
                  }}
                >
                  {t('activities.club.squad.selectYes')}
                </Button>
              ) : null}
            </div>
          ) : null}
          {copied ? (
            <div
              className="text-muted-foreground flex flex-col gap-1 text-sm"
              role="status"
              data-testid="club-session-squad-copied"
              data-count={copied.count}
              data-left-out={copied.leftOut}
            >
              <p>{t('activities.club.squad.copied', { count: copied.count, date: formatDay(copied.startAt) })}</p>
              {copied.leftOut > 0 ? (
                <p data-testid="club-session-squad-copied-left-out">
                  {t('activities.club.squad.copiedLeftOut', { count: copied.leftOut })}
                </p>
              ) : null}
            </div>
          ) : null}
          <ul
            id={LIST_FIELD_ID}
            tabIndex={-1}
            className="flex flex-col divide-y"
            aria-labelledby={titleId}
            {...{ [FIELD_GROUP_ATTRIBUTE]: '' }}
            {...fieldProblemProps(problems, LIST_FIELD_ID)}
          >
            {rows.map((row) => {
              const item = statuses.get(row.personId)
              const checkboxId = `club-session-squad-${row.personId}`
              const checked = selected.has(row.personId)
              return (
                <li
                  key={row.personId}
                  className="flex min-h-11 min-w-0 flex-wrap items-center gap-x-3 gap-y-1 py-2"
                  data-testid="club-session-squad-player"
                  data-person-id={row.personId}
                  data-selected={checked ? 'true' : 'false'}
                >
                  <Checkbox
                    id={checkboxId}
                    checked={checked}
                    disabled={closed || busy}
                    data-testid="club-session-squad-check"
                    onCheckedChange={(next) => {
                      toggle(row.personId, next === true)
                    }}
                  />
                  <label htmlFor={checkboxId} className="flex min-h-11 min-w-0 grow basis-40 items-center break-words">
                    {playerName(row, empty)}
                  </label>
                  <span className="text-muted-foreground text-sm" data-testid="club-session-squad-declaration">
                    {t(`activities.club.attendance.expectation.${row.expectation}`)}
                  </span>
                  {item ? (
                    <MedicalStatusTag
                      item={item}
                      labels={labels}
                      formatDate={formatDate}
                      personId={row.personId}
                      data-testid="club-session-squad-medical"
                    />
                  ) : null}
                </li>
              )
            })}
          </ul>
          <FieldErrorMessage fieldId={LIST_FIELD_ID} message={problems[0]?.message ?? null} />
          {!closed ? (
            <div className="bg-background sticky bottom-0 flex flex-wrap items-center justify-between gap-2 border-t py-2">
              <span className="text-sm" aria-live="polite" data-testid="club-session-squad-count">
                {t('activities.club.squad.selected', { count: selected.size })}
              </span>
              <Button
                type="button"
                disabled={!canSend}
                onClick={() => void send()}
                data-testid="club-session-squad-send"
              >
                {busy
                  ? t('activities.club.squad.sending')
                  : t(read.squad ? 'activities.club.squad.update' : 'activities.club.squad.send')}
              </Button>
            </div>
          ) : null}
        </>
      )}
    </section>
  )
}
