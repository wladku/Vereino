'use client'
// The "Do SZSP" list of `/club/reports/pzpn` (SZSP copy view spec REQ-SZ02, REQ-SZ03, J-SZ02, UI table; #1020): for a
// team of the club's PZPN-certified school, one card per session of the period with the values a coach copies into
// PZPN's SZSP in SZSP's order — type, date, start, end, place, topic — a copy button per value, and the "planned in
// SZSP" tick with who and when. Phase 1 has no SZSP dictionary (Q-SZ01): the type row shows the session kind with
// "choose the type in SZSP" and no copy button, as a wrong SZSP type is what loses the grant. A tick sends the
// fingerprint the card showed; a session changed since is refused (409 for one card, listed for "Mark all") and the
// list reloads. Copy buttons announce "Copied" through a polite live region. Vereino only links to SZSP (REQ-SZ11).
//
// Phase 3 (REQ-SZ07, REQ-SZ08, J-SZ04; #1022): each held session lists its players by surname in SZSP's terms (Polish,
// PZPN's own words) under a collapsible "Attendance" with the time SZSP locks it; the section's coordinator or the
// club administrator (`canOverride`) changes one player's SZSP status with a select (stored as an override, Vereino's
// attendance unchanged; a 409 reloads the list); and the "copied to SZSP" tick works like the planned one, with
// "attendance changed since marked" when a status changed after ticking.
import * as React from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ErrorMessage } from '@open-mercato/ui/backend/detail'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { Alert } from '@open-mercato/ui/primitives/alert'
import { Button } from '@open-mercato/ui/primitives/button'
import { useLocale } from '@open-mercato/shared/lib/i18n/context'
import { MemberSkeleton, StatusTag } from '@vereino/ui'
import { SZSP_URL } from '../../lib/szsp'
import { SZSP_ATTENDANCE_STATUSES, SZSP_STATUS_LABELS, type SzspAttendanceStatus } from '../../lib/szsp-attendance'

type Translate = (key: string, params?: Record<string, string | number>) => string

type SzspItem = {
  occurrenceId: string
  date: string
  start: string
  end: string
  place: string | null
  kind: string
  type: string | null
  typeLabel: string | null
  subtype: string | null
  subtypeLabel: string | null
  typeSource: 'session' | 'series' | 'default' | null
  billable: boolean | null
  warnings: string[]
  topic: string
  cancelled: boolean
  lateForPlanning: boolean
  plannedFingerprint: string
  planned: { at: string; by: { personId: string; name: string | null } | null } | null
  plannedChanged: boolean
  attendance: SzspPlayer[]
  copiedFingerprint: string
  copied: { at: string; by: { personId: string; name: string | null } | null } | null
  copiedChanged: boolean
  lockAt: string
  locked: boolean
}

type SzspPlayer = {
  personId: string
  lastName: string
  firstName: string
  status: SzspAttendanceStatus | null
  overridden: boolean
  attendanceUpdatedAt: string | null
}

type MarkKind = 'planned' | 'copied'

type SzspPage = {
  items: SzspItem[]
  total: number
  level: 'green' | 'bronze' | 'silver' | 'gold'
  planningPeriod: { from: string; to: string }
  planningDeadline: string
  canOverride: boolean
}

type MarkOutcome = { occurrenceId: string; ok: boolean }

const SESSIONS_API = '/api/activities/szsp/sessions'
const MARKS_API = '/api/activities/szsp/marks'
const OVERRIDE_API = '/api/activities/szsp/attendance-override'

function useSzspSessions(groupId: string, from: string, to: string) {
  return useQuery({
    queryKey: ['activities-szsp', groupId, from, to],
    queryFn: async (): Promise<SzspPage> => {
      const params = new URLSearchParams({ groupId, from, to, pageSize: '100' })
      const call = await apiCall<SzspPage>(`${SESSIONS_API}?${params.toString()}`)
      if (!call.ok || !call.result) throw new Error(String(call.status))
      return call.result
    },
  })
}

/** `YYYY-MM-DD` as a short weekday and date in the reader's language (UTC: a calendar date has no zone). */
function dayLabel(date: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
    new Date(`${date}T00:00:00Z`),
  )
}

function instantLabel(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(
    new Date(iso),
  )
}

/** One value with its copy button (none for a value SZSP must not get from us, such as a missing type). */
function CopyRow({
  label,
  value,
  field,
  onCopy,
  t,
  note,
}: {
  label: string
  value: string
  field: string
  onCopy: ((field: string, value: string) => void) | null
  t: Translate
  note?: string
}) {
  return (
    <div className="flex min-h-11 items-center gap-3 border-b py-1 last:border-b-0">
      <dt className="text-muted-foreground w-24 shrink-0 text-sm">{label}</dt>
      {/* The copy button lives inside the `dd`: a `dl` row holds only `dt` and `dd` (axe `definition-list`, #1022). */}
      <dd className="flex min-w-0 flex-1 items-center gap-3">
        <span className="min-w-0 flex-1 break-words" data-testid={`club-szsp-value-${field}`}>
          {value}
          {note ? <span className="text-muted-foreground block text-sm">{note}</span> : null}
        </span>
        {onCopy ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="min-h-11 shrink-0"
            aria-label={t('activities.club.szsp.copyField', { field: label })}
            onClick={() => {
              onCopy(label, value)
            }}
            data-testid={`club-szsp-copy-${field}`}
          >
            {t('activities.club.szsp.copy')}
          </Button>
        ) : null}
      </dd>
    </div>
  )
}

function SessionCard({
  item,
  t,
  locale,
  busy,
  stale,
  onCopy,
  onTick,
  canOverride,
  onOverride,
}: {
  item: SzspItem
  t: Translate
  locale: string
  busy: boolean
  stale: boolean
  onCopy: (field: string, value: string) => void
  onTick: (item: SzspItem, mark: MarkKind, value: boolean) => void
  canOverride: boolean
  onOverride: (item: SzspItem, player: SzspPlayer, status: SzspAttendanceStatus | null) => void
}) {
  const id = React.useId()
  const messageRef = React.useRef<HTMLParagraphElement>(null)
  React.useEffect(() => {
    if (stale) messageRef.current?.focus()
  }, [stale])
  const marker = item.planned?.by?.name ?? t('activities.club.szsp.unknownAuthor')
  return (
    <li
      className="bg-card flex flex-col gap-2 rounded-lg border p-4"
      data-testid="club-szsp-card"
      data-occurrence-id={item.occurrenceId}
    >
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-semibold">
          {dayLabel(item.date, locale)} · {item.start}–{item.end}
        </h3>
        {item.cancelled ? (
          <StatusTag status="canceled" data-testid="club-szsp-cancelled">
            {t('activities.club.szsp.cancelled')}
          </StatusTag>
        ) : null}
        {item.lateForPlanning ? (
          <StatusTag status="warning" data-testid="club-szsp-late">
            {t('activities.club.szsp.late')}
          </StatusTag>
        ) : null}
        {item.plannedChanged ? (
          <StatusTag status="warning" data-testid="club-szsp-changed">
            {t('activities.club.szsp.changed')}
          </StatusTag>
        ) : null}
        {item.billable === false ? (
          <StatusTag status="neutral" data-testid="club-szsp-not-billable">
            {t('activities.szsp.notBillable')}
          </StatusTag>
        ) : null}
      </div>
      {item.warnings.length > 0 ? (
        <ul className="flex flex-col gap-1" data-testid="club-szsp-warnings">
          {item.warnings.map((warning) => (
            <li
              key={warning}
              className="text-status-warning-text flex items-start gap-1.5 text-sm"
              data-testid="club-szsp-warning"
              data-warning={warning}
            >
              <span aria-hidden="true">⚠</span>
              <span>{t(`activities.szsp.warnings.${warning}`)}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <dl className="grid gap-x-6 md:grid-cols-2">
        {/* Phase 2 (#1021): the effective SZSP type and subtype from the club's dictionary, with copy buttons; a
            session without any type shows its kind and asks to choose the type in SZSP, without a copy button. */}
        {item.typeLabel ? (
          <CopyRow
            label={t('activities.club.szsp.fields.type')}
            value={item.typeLabel}
            note={item.typeSource === 'default' ? t('activities.club.szsp.typeProposed') : undefined}
            field="type"
            onCopy={onCopy}
            t={t}
          />
        ) : (
          <CopyRow
            label={t('activities.club.szsp.fields.type')}
            value={t(`activities.types.${item.kind}`)}
            note={t('activities.club.szsp.typeInSzsp')}
            field="type"
            onCopy={null}
            t={t}
          />
        )}
        {item.typeLabel ? (
          <CopyRow
            label={t('activities.club.szsp.fields.subtype')}
            value={item.subtypeLabel ?? '—'}
            field="subtype"
            onCopy={item.subtypeLabel ? onCopy : null}
            t={t}
          />
        ) : null}
        <CopyRow label={t('activities.club.szsp.fields.date')} value={item.date} field="date" onCopy={onCopy} t={t} />
        <CopyRow
          label={t('activities.club.szsp.fields.start')}
          value={item.start}
          field="start"
          onCopy={onCopy}
          t={t}
        />
        <CopyRow label={t('activities.club.szsp.fields.end')} value={item.end} field="end" onCopy={onCopy} t={t} />
        <CopyRow
          label={t('activities.club.szsp.fields.place')}
          value={item.place ?? ''}
          field="place"
          onCopy={item.place ? onCopy : null}
          t={t}
        />
        <CopyRow
          label={t('activities.club.szsp.fields.topic')}
          value={item.topic}
          field="topic"
          onCopy={onCopy}
          t={t}
        />
      </dl>
      <div className="flex min-h-11 items-center gap-3">
        <input
          id={`${id}-planned`}
          type="checkbox"
          className="size-5"
          checked={item.planned !== null}
          disabled={busy}
          onChange={(event) => {
            onTick(item, 'planned', event.target.checked)
          }}
          data-testid="club-szsp-planned"
        />
        {/* The label fills the 44 px row, so a tap anywhere beside the box ticks it (R05.1, #1311). */}
        <label htmlFor={`${id}-planned`} className="flex flex-1 items-center self-stretch text-sm">
          {item.planned
            ? t('activities.club.szsp.plannedBy', { name: marker, at: instantLabel(item.planned.at, locale) })
            : t('activities.club.szsp.planned')}
        </label>
      </div>
      {item.cancelled ? null : (
        <AttendancePart
          item={item}
          t={t}
          locale={locale}
          busy={busy}
          canOverride={canOverride}
          onTick={onTick}
          onOverride={onOverride}
        />
      )}
      {stale ? (
        <p
          ref={messageRef}
          tabIndex={-1}
          role="alert"
          className="text-status-error-text text-sm"
          data-testid="club-szsp-stale"
        >
          {t('activities.club.szsp.stale')}
        </p>
      ) : null}
    </li>
  )
}

/** The players of a held session in SZSP's order and terms, the lock time and the "copied to SZSP" tick (phase 3). */
function AttendancePart({
  item,
  t,
  locale,
  busy,
  canOverride,
  onTick,
  onOverride,
}: {
  item: SzspItem
  t: Translate
  locale: string
  busy: boolean
  canOverride: boolean
  onTick: (item: SzspItem, mark: MarkKind, value: boolean) => void
  onOverride: (item: SzspItem, player: SzspPlayer, status: SzspAttendanceStatus | null) => void
}) {
  const id = React.useId()
  const notMarked = item.attendance.filter((player) => player.status === null).length
  const copier = item.copied?.by?.name ?? t('activities.club.szsp.unknownAuthor')
  return (
    <div className="flex flex-col gap-2 border-t pt-2">
      <details data-testid="club-szsp-attendance">
        <summary className="flex min-h-11 cursor-pointer flex-wrap items-center gap-2 text-sm font-medium">
          <span>{t('activities.club.szsp.attendance.title', { count: item.attendance.length })}</span>
          <span className="text-muted-foreground font-normal" data-testid="club-szsp-lock">
            {item.locked
              ? t('activities.club.szsp.attendance.locked')
              : t('activities.club.szsp.attendance.locksAt', { at: instantLabel(item.lockAt, locale) })}
          </span>
        </summary>
        {item.attendance.length === 0 ? (
          <p className="text-muted-foreground py-2 text-sm">{t('activities.club.szsp.attendance.empty')}</p>
        ) : (
          <ul className="flex flex-col">
            {item.attendance.map((player) => (
              <li
                key={player.personId}
                className="flex flex-col gap-1 border-b py-2 last:border-b-0 sm:flex-row sm:items-center sm:gap-3"
                data-testid="club-szsp-player"
                data-person-id={player.personId}
              >
                <div className="flex min-h-11 min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="min-w-0 flex-1">
                    {player.lastName} {player.firstName}
                  </span>
                  <span
                    className="text-sm font-medium"
                    data-testid="club-szsp-status"
                    data-status={player.status ?? ''}
                  >
                    {player.status ? SZSP_STATUS_LABELS[player.status] : t('activities.club.szsp.attendance.notMarked')}
                  </span>
                  {player.overridden ? (
                    <span className="text-muted-foreground w-full text-xs sm:w-auto" data-testid="club-szsp-overridden">
                      {t('activities.club.szsp.attendance.overridden')}
                    </span>
                  ) : null}
                </div>
                {canOverride ? (
                  <>
                    <label htmlFor={`${id}-${player.personId}`} className="sr-only">
                      {t('activities.club.szsp.attendance.statusFor', {
                        name: `${player.firstName} ${player.lastName}`,
                      })}
                    </label>
                    <select
                      id={`${id}-${player.personId}`}
                      className="border-input bg-background min-h-11 w-full rounded-md border pr-8 pl-2 text-sm sm:w-56"
                      value={player.overridden && player.status ? player.status : ''}
                      disabled={busy || player.attendanceUpdatedAt === null}
                      onChange={(event) => {
                        const value = event.target.value
                        onOverride(item, player, value === '' ? null : (value as SzspAttendanceStatus))
                      }}
                      data-testid="club-szsp-override"
                    >
                      <option value="">
                        {player.status && !player.overridden
                          ? t('activities.club.szsp.attendance.mapped', { status: SZSP_STATUS_LABELS[player.status] })
                          : t('activities.club.szsp.attendance.fromVereino')}
                      </option>
                      {SZSP_ATTENDANCE_STATUSES.map((status) => (
                        <option key={status} value={status}>
                          {SZSP_STATUS_LABELS[status]}
                        </option>
                      ))}
                    </select>
                  </>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </details>
      {notMarked > 0 ? (
        <p className="text-muted-foreground text-sm" data-testid="club-szsp-not-marked">
          {t('activities.club.szsp.attendance.notMarkedCount', { count: notMarked })}
        </p>
      ) : null}
      <div className="flex min-h-11 flex-wrap items-center gap-3">
        <input
          id={`${id}-copied`}
          type="checkbox"
          className="size-5"
          checked={item.copied !== null}
          disabled={busy}
          onChange={(event) => {
            onTick(item, 'copied', event.target.checked)
          }}
          data-testid="club-szsp-copied"
        />
        {/* The label fills the 44 px row, so a tap anywhere beside the box ticks it (R05.1, #1311). */}
        <label htmlFor={`${id}-copied`} className="flex flex-1 items-center self-stretch text-sm">
          {item.copied
            ? t('activities.club.szsp.copiedBy', { name: copier, at: instantLabel(item.copied.at, locale) })
            : t('activities.club.szsp.copiedMark')}
        </label>
        {item.copiedChanged ? (
          <StatusTag status="warning" data-testid="club-szsp-copied-changed">
            {t('activities.club.szsp.attendance.changed')}
          </StatusTag>
        ) : null}
        {item.locked ? (
          <StatusTag status="closed" data-testid="club-szsp-locked">
            {t('activities.club.szsp.attendance.locked')}
          </StatusTag>
        ) : null}
      </div>
    </div>
  )
}

/** The list for one school team and a period; the parent shows it only when the team is a school team. */
export function ClubSzspList({ groupId, from, to, t }: { groupId: string; from: string; to: string; t: Translate }) {
  const locale = useLocale()
  const queryClient = useQueryClient()
  const sessions = useSzspSessions(groupId, from, to)
  const [busy, setBusy] = React.useState(false)
  const [staleIds, setStaleIds] = React.useState<ReadonlySet<string>>(new Set())
  const [announcement, setAnnouncement] = React.useState('')

  const reload = React.useCallback(
    () => queryClient.invalidateQueries({ queryKey: ['activities-szsp', groupId, from, to] }),
    [queryClient, groupId, from, to],
  )

  const copy = React.useCallback(
    (field: string, value: string) => {
      void (async () => {
        try {
          await navigator.clipboard.writeText(value)
          setAnnouncement(t('activities.club.szsp.copied', { field }))
        } catch {
          flash(t('activities.club.szsp.errors.copy'), 'error')
        }
      })()
    },
    [t],
  )

  const mark = React.useCallback(
    async (items: readonly SzspItem[], kind: MarkKind, value: boolean) => {
      setBusy(true)
      try {
        const call = await apiCall<{ results?: MarkOutcome[] }>(MARKS_API, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            mark: kind,
            value,
            sessions: items.map((item) => ({
              occurrenceId: item.occurrenceId,
              fingerprint: kind === 'copied' ? item.copiedFingerprint : item.plannedFingerprint,
            })),
          }),
        })
        if (call.status === 409) {
          setStaleIds(new Set(items.map((item) => item.occurrenceId)))
        } else if (!call.ok) {
          flash(t('activities.club.szsp.errors.mark'), 'error')
        } else {
          const refused = (call.result?.results ?? []).filter((outcome) => !outcome.ok).map((o) => o.occurrenceId)
          setStaleIds(new Set(refused))
          if (refused.length > 0) flash(t('activities.club.szsp.someStale', { count: refused.length }), 'warning')
          else if (!value) flash(t('activities.club.szsp.unmarkedFlash'), 'success')
          else
            flash(
              t(kind === 'copied' ? 'activities.club.szsp.copiedFlash' : 'activities.club.szsp.markedFlash'),
              'success',
            )
        }
        await reload()
      } finally {
        setBusy(false)
      }
    },
    [reload, t],
  )

  const override = React.useCallback(
    async (item: SzspItem, player: SzspPlayer, status: SzspAttendanceStatus | null) => {
      if (!player.attendanceUpdatedAt) return
      setBusy(true)
      try {
        const call = await apiCall(OVERRIDE_API, {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            occurrenceId: item.occurrenceId,
            personId: player.personId,
            status,
            updatedAt: player.attendanceUpdatedAt,
          }),
        })
        if (call.status === 409) flash(t('activities.club.szsp.attendance.conflict'), 'warning')
        else if (!call.ok) flash(t('activities.club.szsp.errors.override'), 'error')
        else flash(t('activities.club.szsp.attendance.savedFlash'), 'success')
        await reload()
      } finally {
        setBusy(false)
      }
    },
    [reload, t],
  )

  let body: React.ReactNode
  const data = sessions.data
  if (!data && sessions.isFetching) {
    body = <MemberSkeleton shape="rows" label={t('activities.club.szsp.loading')} />
  } else if (!data) {
    body = (
      <ErrorMessage
        label={t('activities.club.szsp.errors.load')}
        action={
          <Button type="button" variant="outline" className="min-h-11" onClick={() => void sessions.refetch()}>
            {t('activities.club.actions.retry')}
          </Button>
        }
      />
    )
  } else if (data.items.length === 0) {
    body = (
      <p className="text-muted-foreground" data-testid="club-szsp-empty">
        {t('activities.club.szsp.empty')}
      </p>
    )
  } else {
    const unplanned = data.items.filter((item) => item.planned === null)
    const changed = data.items.filter((item) => item.plannedChanged).length
    const warned = data.items.filter((item) => item.warnings.length > 0).length
    body = (
      <div className="flex flex-col gap-3">
        <p className="text-sm" data-testid="club-szsp-summary">
          {t('activities.club.szsp.summary', { unplanned: unplanned.length, changed })}
          {warned > 0 ? (
            <span data-testid="club-szsp-summary-warnings">
              {' · '}
              {t('activities.club.szsp.summaryWarnings', { count: warned })}
            </span>
          ) : null}
        </p>
        {unplanned.length > 0 ? (
          <div>
            <Button
              type="button"
              className="h-auto min-h-11 max-w-full whitespace-normal"
              disabled={busy}
              onClick={() => void mark(unplanned, 'planned', true)}
              data-testid="club-szsp-mark-all"
            >
              {t('activities.club.szsp.markAll')}
            </Button>
          </div>
        ) : null}
        <ul className="flex flex-col gap-3">
          {data.items.map((item) => (
            <SessionCard
              key={item.occurrenceId}
              item={item}
              t={t}
              locale={locale}
              busy={busy}
              stale={staleIds.has(item.occurrenceId)}
              onCopy={copy}
              onTick={(target, kind, value) => void mark([target], kind, value)}
              canOverride={data.canOverride}
              onOverride={(target, player, status) => void override(target, player, status)}
            />
          ))}
        </ul>
      </div>
    )
  }

  return (
    <section
      className="flex flex-col gap-3 border-t pt-4"
      aria-labelledby="club-szsp-heading"
      data-testid="club-szsp-list"
    >
      <h2 id="club-szsp-heading" className="text-lg font-semibold">
        {t('activities.club.szsp.title')}
      </h2>
      {data ? (
        <p className="text-sm" data-testid="club-szsp-deadline">
          {t('activities.club.szsp.deadline', {
            level: t(`activities.club.szsp.level.${data.level}`),
            date: dayLabel(data.planningDeadline, locale),
          })}
        </p>
      ) : null}
      <Alert style="light" status="information">
        {t('activities.club.szsp.intro')}{' '}
        <a
          href={SZSP_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="underline underline-offset-2"
          data-testid="club-szsp-link"
        >
          {t('activities.club.szsp.openSzsp')}
        </a>
      </Alert>
      {body}
      <p className="sr-only" aria-live="polite" data-testid="club-szsp-announcement">
        {announcement}
      </p>
    </section>
  )
}
