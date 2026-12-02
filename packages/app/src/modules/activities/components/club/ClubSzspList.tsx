'use client'
// The "Do SZSP" list of `/club/reports/pzpn` (SZSP copy view spec REQ-SZ02, REQ-SZ03, J-SZ02, UI table; #1020): for a
// team of the club's PZPN-certified school, one card per session of the period with the values a coach copies into
// PZPN's SZSP in SZSP's order — type, date, start, end, place, topic — a copy button per value, and the "planned in
// SZSP" tick with who and when. Phase 1 has no SZSP dictionary (Q-SZ01): the type row shows the session kind with
// "choose the type in SZSP" and no copy button, as a wrong SZSP type is what loses the grant. A tick sends the
// fingerprint the card showed; a session changed since is refused (409 for one card, listed for "Mark all") and the
// list reloads. Copy buttons announce "Copied" through a polite live region. Vereino only links to SZSP (REQ-SZ11).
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
}

type SzspPage = {
  items: SzspItem[]
  total: number
  level: 'green' | 'bronze' | 'silver' | 'gold'
  planningPeriod: { from: string; to: string }
  planningDeadline: string
}

type MarkOutcome = { occurrenceId: string; ok: boolean }

const SESSIONS_API = '/api/activities/szsp/sessions'
const MARKS_API = '/api/activities/szsp/marks'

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
      <dd className="min-w-0 flex-1 break-words" data-testid={`club-szsp-value-${field}`}>
        {value}
        {note ? <span className="text-muted-foreground block text-sm">{note}</span> : null}
      </dd>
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
}: {
  item: SzspItem
  t: Translate
  locale: string
  busy: boolean
  stale: boolean
  onCopy: (field: string, value: string) => void
  onTick: (item: SzspItem, value: boolean) => void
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
            onTick(item, event.target.checked)
          }}
          data-testid="club-szsp-planned"
        />
        <label htmlFor={`${id}-planned`} className="text-sm">
          {item.planned
            ? t('activities.club.szsp.plannedBy', { name: marker, at: instantLabel(item.planned.at, locale) })
            : t('activities.club.szsp.planned')}
        </label>
      </div>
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
    async (items: readonly SzspItem[], value: boolean) => {
      setBusy(true)
      try {
        const call = await apiCall<{ results?: MarkOutcome[] }>(MARKS_API, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            mark: 'planned',
            value,
            sessions: items.map((item) => ({ occurrenceId: item.occurrenceId, fingerprint: item.plannedFingerprint })),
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
          else flash(t(value ? 'activities.club.szsp.markedFlash' : 'activities.club.szsp.unmarkedFlash'), 'success')
        }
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
              className="min-h-11"
              disabled={busy}
              onClick={() => void mark(unplanned, true)}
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
              onTick={(target, value) => void mark([target], value)}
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
