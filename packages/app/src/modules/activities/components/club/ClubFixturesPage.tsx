'use client'
// `/club/fixtures` — Import fixtures (fixture import spec `.ai/specs/2026-12-19-vereino-fixture-import.md`, phase 1,
// UI contract; J-FI01, J-FI02, J-FI04; #1853): the section coordinator (or the club administrator) picks a team,
// downloads the empty template (a CSV built here from the catalog, DD-FI06), uploads the filled file and sees every row
// classified by `POST /api/activities/fixtures/preview`. Changing our team, the home place or the match length runs the
// preview again. Only new, adopted, updated and moved rows have a keep box (checked by default); "Import N matches"
// hashes the kept rows' stamps (SHA-256 in the browser, `previewDigestText`) and sends them to
// `POST /api/activities/fixtures/commit`. A 409 (stale or conflict) keeps the file and offers "Check again". The teams
// come from `GET /api/groups/groups` (the caller's scope, `team` groups only); the places from the event form's options.
// One card per row; from `md` up the card lays its cells out as a table row. States: loading, no team, file problems
// in `ErrorSummary`, provider failure, conflict banner, success summary. Phase 2 (#1870; REQ-FI07): "Undo last import"
// on the success summary and in the team's history line (`GET /api/activities/fixtures/commit?groupId=`, the caller's
// own last import that can still be undone); the undo sends `{ undoToken }` to the commit route, and a 409
// `fixture_undo_blocked` says why nothing changed.
import * as React from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { ErrorMessage } from '@open-mercato/ui/backend/detail'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { Alert } from '@open-mercato/ui/primitives/alert'
import { Button } from '@open-mercato/ui/primitives/button'
import { Input } from '@open-mercato/ui/primitives/input'
import { Label } from '@open-mercato/ui/primitives/label'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import {
  ErrorSummary,
  FieldErrorMessage,
  MemberSkeleton,
  RequiredMark,
  RequiredNote,
  StatusTag,
  fieldProblemProps,
  focusFirstProblem,
  problemOf,
  useClubTimeZone,
  type FieldProblem,
  type StatusTagStatus,
} from '@vereino/ui'
import {
  FIXTURE_COLUMNS,
  MATCH_MINUTES_DEFAULT,
  MATCH_MINUTES_MAX,
  MATCH_MINUTES_MIN,
  previewDigestText,
  type FixtureColumn,
} from '../../lib/fixture-import'
import { ActivitiesClubFrame } from './ActivitiesClubFrame'
import { OWN_FORBIDDEN_STATE } from '../client-helpers'

type Translate = (key: string, params?: Record<string, string | number>) => string

type TeamOption = { id: string; name: string; sectionName?: string | null; kind?: string | null }
type PlaceOption = { id: string; label: string; isExternal: boolean }

type PreviewFixture = {
  rowNo: number
  date: string
  time: string
  home: string
  away: string
  venue: string | null
  round: string | null
}
type ExistingRef = { activityId: string; occurrenceId: string; startAt: string; endAt: string }
type PreviewRow = {
  rowNo: number
  fixture: PreviewFixture | null
  classification: string
  wouldBe?: string
  changes?: string[]
  conflict?: {
    kind: string
    blocks?: Array<{ reason: string; startAt: string; endAt: string }>
    sessions?: Array<{ activityName: string | null; startAt: string; endAt: string }>
    opening?: Array<{ from: string; to: string }>
  }
  error?: { code: string; column: FixtureColumn | null }
  raw?: { date: string | null; time: string | null; home: string | null; away: string | null }
  existing?: ExistingRef
  possibleMatch?: ExistingRef
  target?: { startAt: string; endAt: string }
  stamp?: string
}
type Preview = {
  teamNames: string[]
  ourTeam: string | null
  homePlaceId: string | null
  matchMinutes: number
  rows: PreviewRow[]
  notInFile: Array<{ occurrenceId: string; startAt: string; name: string }>
  providerFailed: boolean
  counts: Record<string, number>
}
type CommitAnswer = {
  created: number
  adopted: number
  updated: number
  moved: number
  opponentsCreated: number
  undoToken: string | null
}
type LastImport = {
  at: string
  created: number
  adopted: number
  updated: number
  moved: number
  undoToken: string
}
type ApiError = { error?: string; code?: string; problem?: string; columns?: string[] }

const FILE_FIELD = 'fixtures-file'
const TEAM_FIELD = 'fixtures-team'

const BADGE: Record<string, StatusTagStatus> = {
  new: 'success',
  adopted: 'info',
  updated: 'info',
  moved: 'info',
  unchanged: 'neutral',
  conflict: 'warning',
  past: 'closed',
  not_our_team: 'declined',
  error: 'error',
  unclassified: 'neutral',
}

function useTeams() {
  return useQuery({
    queryKey: ['activities-fixtures-teams'],
    queryFn: async (): Promise<TeamOption[]> => {
      const call = await apiCall<{ items?: TeamOption[] }>(
        '/api/groups/groups?isActive=true&sortField=name&sortDir=asc&pageSize=100',
      )
      if (!call.ok || !call.result) throw new Error(String(call.status))
      return (call.result.items ?? [])
        .filter((group) => group.kind === 'team')
        .sort((a, b) => (a.sectionName ?? '').localeCompare(b.sectionName ?? '') || a.name.localeCompare(b.name))
    },
  })
}

function usePlaces() {
  return useQuery({
    queryKey: ['activities-fixtures-places'],
    queryFn: async (): Promise<PlaceOption[]> => {
      const call = await apiCall<{ places?: PlaceOption[] }>('/api/activities/events/options', OWN_FORBIDDEN_STATE)
      if (!call.ok || !call.result) return []
      return (call.result.places ?? []).filter((place) => !place.isExternal)
    },
  })
}

/** The caller's last import of the team that can still be undone (the history line); null when none or refused. */
function useLastImport(groupId: string | null) {
  return useQuery({
    queryKey: ['activities-fixtures-last-import', groupId],
    enabled: Boolean(groupId),
    queryFn: async (): Promise<LastImport | null> => {
      const call = await apiCall<{ lastImport?: LastImport | null }>(
        `/api/activities/fixtures/commit?groupId=${encodeURIComponent(String(groupId))}`,
        OWN_FORBIDDEN_STATE,
      )
      return call.ok ? (call.result?.lastImport ?? null) : null
    },
  })
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** The empty template: UTF-8 BOM, `;`, the column names of the UI language (DD-FI06). */
function downloadTemplate(t: Translate) {
  const header = FIXTURE_COLUMNS.map((column) => t(`activities.fixtures.columns.${column}`)).join(';')
  const blob = new Blob([`\uFEFF${header}\r\n`], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = t('activities.fixtures.template.fileName')
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

function formatWhen(iso: string, locale: string, timeZone: string | null): string {
  return new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    ...(timeZone ? { timeZone } : {}),
  }).format(new Date(iso))
}

function formatTime(iso: string, locale: string, timeZone: string | null): string {
  return new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    ...(timeZone ? { timeZone } : {}),
  }).format(new Date(iso))
}

/** The problem line of a row: its error, its conflict, its changes or what it adopts or moves. */
function rowNote(t: Translate, row: PreviewRow, locale: string, timeZone: string | null): string | null {
  if (row.error) {
    const column = row.error.column ? t(`activities.fixtures.columns.${row.error.column}`) : ''
    return t(`activities.fixtures.rowErrors.${row.error.code}`, { column })
  }
  if (row.conflict) {
    if (row.conflict.kind === 'closed') {
      const hours = (row.conflict.opening ?? []).map((window) => `${window.from}–${window.to}`).join(', ')
      return t('activities.fixtures.conflict.closed', { hours: hours || '—' })
    }
    const items = [
      ...(row.conflict.blocks ?? []).map((block) => ({
        name: block.reason,
        startAt: block.startAt,
        endAt: block.endAt,
      })),
      ...(row.conflict.sessions ?? []).map((session) => ({
        name: session.activityName ?? t('activities.fixtures.conflict.session'),
        startAt: session.startAt,
        endAt: session.endAt,
      })),
    ]
    if (items.length === 0) return t('activities.fixtures.conflict.capacity')
    return items
      .map((item) =>
        t('activities.fixtures.conflict.item', {
          name: item.name,
          from: formatTime(item.startAt, locale, timeZone),
          to: formatTime(item.endAt, locale, timeZone),
        }),
      )
      .join('; ')
  }
  if (
    (row.classification === 'updated' || row.classification === 'adopted' || row.classification === 'moved') &&
    row.existing
  ) {
    const was = formatWhen(row.existing.startAt, locale, timeZone)
    const changes = (row.changes ?? []).map((change) => t(`activities.fixtures.changes.${change}`)).join(', ')
    return changes
      ? t('activities.fixtures.note.changed', { was, changes })
      : t('activities.fixtures.note.adoptedAsIs', { was })
  }
  if (row.possibleMatch) {
    return t('activities.fixtures.note.possibleMatch', {
      when: formatWhen(row.possibleMatch.startAt, locale, timeZone),
    })
  }
  return null
}

function FixtureImport({ t }: { t: Translate }) {
  const searchParams = useSearchParams()
  const timeZone = useClubTimeZone()
  const locale = useLocale()
  const id = React.useId()
  const teams = useTeams()
  const places = usePlaces()
  const [groupId, setGroupId] = React.useState<string>(searchParams?.get('groupId') ?? '')
  const [file, setFile] = React.useState<File | null>(null)
  // A new key empties the file input after a successful import or "Start over".
  const [fileKey, setFileKey] = React.useState(0)
  const [matchMinutes, setMatchMinutes] = React.useState<string>(String(MATCH_MINUTES_DEFAULT))
  const [preview, setPreview] = React.useState<Preview | null>(null)
  const [keep, setKeep] = React.useState<Set<number>>(new Set())
  const [busy, setBusy] = React.useState(false)
  const [problems, setProblems] = React.useState<FieldProblem[]>([])
  const [failure, setFailure] = React.useState<string | null>(null)
  const [stale, setStale] = React.useState<string | null>(null)
  const [done, setDone] = React.useState<CommitAnswer | null>(null)
  const summaryRef = React.useRef<HTMLHeadingElement>(null)
  const fileId = `${id}-${FILE_FIELD}`
  const teamId = `${id}-${TEAM_FIELD}`

  const items = teams.data
  // A `?groupId=` outside the list (another section's team, another club's id) selects nothing, never another team.
  const selected = groupId ? items?.find((team) => team.id === groupId) : items?.[0]
  const lastImport = useLastImport(selected?.id ?? null)
  const [undoProblem, setUndoProblem] = React.useState<string | null>(null)

  const undo = async (undoToken: string) => {
    setBusy(true)
    setUndoProblem(null)
    try {
      const call = await apiCall<ApiError>('/api/activities/fixtures/commit', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ undoToken }),
      })
      if (call.ok) {
        setDone(null)
        flash(t('activities.fixtures.undo.done'), 'success')
      } else {
        const code = (call.result ?? {}).code
        setUndoProblem(
          code === 'fixture_undo_blocked'
            ? t('activities.fixtures.undo.blocked')
            : t('activities.fixtures.undo.failed'),
        )
      }
      await lastImport.refetch()
    } finally {
      setBusy(false)
    }
  }

  const runPreview = async (
    choices: { ourTeam?: string | null; homePlaceId?: string | null; minutes?: string } = {},
  ) => {
    const missing: FieldProblem[] = []
    if (!selected) missing.push({ fieldId: teamId, message: t('activities.fixtures.problems.team') })
    if (!file) missing.push({ fieldId: fileId, message: t('activities.fixtures.problems.file') })
    setProblems(missing)
    setFailure(null)
    setStale(null)
    setDone(null)
    if (missing.length > 0 || !selected || !file) {
      focusFirstProblem(missing)
      return
    }
    setBusy(true)
    try {
      const body = new FormData()
      body.append('groupId', selected.id)
      body.append('file', file)
      const ourTeam = choices.ourTeam !== undefined ? choices.ourTeam : (preview?.ourTeam ?? null)
      const homePlaceId = choices.homePlaceId !== undefined ? choices.homePlaceId : (preview?.homePlaceId ?? null)
      if (ourTeam) body.append('ourTeam', ourTeam)
      if (homePlaceId) body.append('homePlaceId', homePlaceId)
      body.append('matchMinutes', choices.minutes ?? matchMinutes)
      const call = await apiCall<Preview & ApiError>('/api/activities/fixtures/preview', { method: 'POST', body })
      if (!call.ok || !call.result || !('rows' in call.result)) {
        const answer = (call.result ?? {}) as ApiError
        const message =
          answer.code === 'fixture_format_invalid' && answer.problem
            ? t(`activities.fixtures.fileProblems.${answer.problem}`, {
                columns: (answer.columns ?? []).map((column) => t(`activities.fixtures.columns.${column}`)).join(', '),
              })
            : (answer.error ?? t('activities.fixtures.errors.preview'))
        const fileProblem = [{ fieldId: fileId, message }]
        setProblems(fileProblem)
        setPreview(null)
        focusFirstProblem(fileProblem)
        return
      }
      const answer = call.result
      setPreview(answer)
      setKeep(new Set(answer.rows.filter((row) => row.stamp).map((row) => row.rowNo)))
      setMatchMinutes(String(answer.matchMinutes))
      requestAnimationFrame(() => summaryRef.current?.focus())
    } finally {
      setBusy(false)
    }
  }

  const commit = async () => {
    if (!preview || !selected || keep.size === 0 || !preview.ourTeam) return
    setBusy(true)
    setFailure(null)
    setStale(null)
    try {
      const keepList = [...keep].sort((a, b) => a - b)
      const previewHash = await sha256Hex(previewDigestText(preview.rows, keepList))
      const call = await apiCall<CommitAnswer & ApiError>('/api/activities/fixtures/commit', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          groupId: selected.id,
          ourTeam: preview.ourTeam,
          homePlaceId: preview.homePlaceId,
          matchMinutes: preview.matchMinutes,
          fixtures: preview.rows.flatMap((row) => (row.fixture ? [row.fixture] : [])),
          keep: keepList,
          previewHash,
        }),
      })
      if (call.ok && call.result) {
        setDone(call.result)
        setUndoProblem(null)
        void lastImport.refetch()
        setPreview(null)
        setFile(null)
        setFileKey((current) => current + 1)
        requestAnimationFrame(() => summaryRef.current?.focus())
        return
      }
      const answer = (call.result ?? {}) as ApiError
      if (call.status === 409)
        setStale(t(`activities.fixtures.stale.${answer.code === 'fixture_conflict' ? 'conflict' : 'changed'}`))
      else setFailure(answer.error ?? t('activities.fixtures.errors.commit'))
    } finally {
      setBusy(false)
    }
  }

  if (!items && teams.isFetching) return <MemberSkeleton shape="fields" label={t('activities.fixtures.loading')} />
  if (!items) {
    return (
      <ErrorMessage
        label={t('activities.fixtures.errors.teams')}
        action={
          <Button type="button" variant="outline" className="min-h-11" onClick={() => void teams.refetch()}>
            {t('activities.club.actions.retry')}
          </Button>
        }
      />
    )
  }
  if (items.length === 0) {
    return (
      <div className="flex flex-col gap-2" data-testid="fixtures-no-team">
        <p className="text-muted-foreground">{t('activities.fixtures.empty')}</p>
        <Link href="/club/calendar" className="text-primary inline-flex min-h-11 items-center text-sm underline">
          {t('activities.fixtures.toCalendar')}
        </Link>
      </div>
    )
  }

  const keptCount = keep.size
  const counts = preview?.counts ?? {}
  const summaryParts = Object.entries(counts)
    .filter(([, count]) => count > 0)
    .map(([classification, count]) => t(`activities.fixtures.count.${classification}`, { count }))

  return (
    <div className="flex flex-col gap-4 pb-24 md:pb-4">
      <form
        className="flex flex-col gap-4"
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          void runPreview({ ourTeam: null, homePlaceId: null })
        }}
      >
        <ErrorSummary
          title={t('activities.fixtures.problems.title')}
          problems={problems}
          data-testid="fixtures-problems"
        />
        <RequiredNote text={t('foundation.forms.requiredNote')} />
        <div className="flex flex-col gap-1">
          <Label htmlFor={teamId}>
            {t('activities.fixtures.team')}
            <RequiredMark />
          </Label>
          <select
            id={teamId}
            className="border-input bg-background focus-visible:ring-ring min-h-11 rounded-md border px-3 text-base focus-visible:ring-2 focus-visible:outline-none"
            value={selected?.id ?? ''}
            aria-required
            {...fieldProblemProps(problems, teamId)}
            onChange={(event) => {
              setGroupId(event.target.value)
              setPreview(null)
              setDone(null)
              setUndoProblem(null)
            }}
            data-testid="fixtures-team"
          >
            {selected ? null : <option value="">{t('activities.fixtures.pickTeam')}</option>}
            {items.map((team) => (
              <option key={team.id} value={team.id}>
                {team.sectionName ? `${team.name} (${team.sectionName})` : team.name}
              </option>
            ))}
          </select>
          <FieldErrorMessage fieldId={teamId} message={problemOf(problems, teamId)} />
          {lastImport.data && !done ? (
            <div className="flex flex-wrap items-center gap-2 text-sm" data-testid="fixtures-last-import">
              <span className="text-muted-foreground">
                {t('activities.fixtures.history.line', {
                  when: formatWhen(lastImport.data.at, locale, timeZone),
                  created: lastImport.data.created,
                  adopted: lastImport.data.adopted,
                  moved: lastImport.data.updated + lastImport.data.moved,
                })}
              </span>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                disabled={busy}
                onClick={() => void undo(lastImport.data?.undoToken ?? '')}
                data-testid="fixtures-history-undo"
              >
                {t('activities.fixtures.undo.action')}
              </Button>
            </div>
          ) : null}
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={fileId}>
            {t('activities.fixtures.file')}
            <RequiredMark />
          </Label>
          <Input
            key={fileKey}
            id={fileId}
            type="file"
            accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="min-h-11"
            aria-required
            {...fieldProblemProps(problems, fileId, `${fileId}-hint`)}
            onChange={(event) => {
              setFile(event.target.files?.[0] ?? null)
              setPreview(null)
              setDone(null)
              if (event.target.files?.[0]) setProblems((current) => current.filter((item) => item.fieldId !== fileId))
            }}
            data-testid="fixtures-file"
          />
          <p id={`${fileId}-hint`} className="text-muted-foreground text-sm">
            {t('activities.fixtures.fileHint')}
          </p>
          <FieldErrorMessage fieldId={fileId} message={problemOf(problems, fileId)} data-testid="fixtures-file-error" />
          <Button
            type="button"
            variant="link"
            className="min-h-11 self-start px-0"
            onClick={() => {
              downloadTemplate(t)
            }}
            data-testid="fixtures-template"
          >
            {t('activities.fixtures.template.download')}
          </Button>
        </div>
        <Button type="submit" className="min-h-11 self-start" disabled={busy} data-testid="fixtures-preview">
          {t('activities.fixtures.preview')}
        </Button>
      </form>

      <div aria-live="polite">
        {done ? (
          <section className="flex flex-col gap-2 rounded-lg border p-4" data-testid="fixtures-done">
            <h2 ref={summaryRef} tabIndex={-1} className="text-lg font-semibold focus:outline-none">
              {t('activities.fixtures.done.title')}
            </h2>
            <p>
              {t('activities.fixtures.done.summary', {
                created: done.created,
                adopted: done.adopted,
                moved: done.updated + done.moved,
                opponents: done.opponentsCreated,
              })}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {done.undoToken ? (
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  disabled={busy}
                  onClick={() => void undo(done.undoToken ?? '')}
                  data-testid="fixtures-undo"
                >
                  {t('activities.fixtures.undo.action')}
                </Button>
              ) : null}
              <Link href="/club/calendar" className="text-primary inline-flex min-h-11 items-center text-sm underline">
                {t('activities.fixtures.toCalendar')}
              </Link>
            </div>
          </section>
        ) : null}
        {undoProblem ? (
          <Alert style="light" status="error" data-testid="fixtures-undo-problem">
            {undoProblem}
          </Alert>
        ) : null}
        {preview ? (
          <section className="flex flex-col gap-4" aria-labelledby={`${id}-summary`} data-testid="fixtures-result">
            <h2
              id={`${id}-summary`}
              ref={summaryRef}
              tabIndex={-1}
              className="text-lg font-semibold focus:outline-none"
            >
              {t('activities.fixtures.summary')}
            </h2>
            <p data-testid="fixtures-counts">{summaryParts.join(' · ')}</p>
            <div className="grid gap-4 md:grid-cols-3">
              <div className="flex min-w-0 flex-col gap-1">
                <Label htmlFor={`${id}-our`}>
                  {t('activities.fixtures.ourTeam')}
                  <RequiredMark />
                </Label>
                <select
                  id={`${id}-our`}
                  className="border-input bg-background min-h-11 w-full min-w-0 rounded-md border px-3 text-base"
                  value={preview.ourTeam ?? ''}
                  aria-required
                  aria-describedby={`${id}-our-hint`}
                  onChange={(event) => void runPreview({ ourTeam: event.target.value || null })}
                  data-testid="fixtures-our-team"
                >
                  {preview.ourTeam ? null : <option value="">{t('activities.fixtures.pickOurTeam')}</option>}
                  {preview.teamNames.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
                <p id={`${id}-our-hint`} className="text-muted-foreground text-sm">
                  {preview.ourTeam ? t('activities.fixtures.ourTeamHint') : t('activities.fixtures.ourTeamPick')}
                </p>
              </div>
              <div className="flex min-w-0 flex-col gap-1">
                <Label htmlFor={`${id}-place`}>{t('activities.fixtures.homePlace')}</Label>
                <select
                  id={`${id}-place`}
                  className="border-input bg-background min-h-11 w-full min-w-0 rounded-md border px-3 text-base"
                  value={preview.homePlaceId ?? ''}
                  onChange={(event) => void runPreview({ homePlaceId: event.target.value || null })}
                  data-testid="fixtures-home-place"
                >
                  <option value="">{t('activities.fixtures.noHomePlace')}</option>
                  {(places.data ?? []).map((place) => (
                    <option key={place.id} value={place.id}>
                      {place.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex min-w-0 flex-col gap-1">
                <Label htmlFor={`${id}-minutes`}>{t('activities.fixtures.matchMinutes')}</Label>
                <Input
                  id={`${id}-minutes`}
                  type="number"
                  inputMode="numeric"
                  min={MATCH_MINUTES_MIN}
                  max={MATCH_MINUTES_MAX}
                  className="min-h-11"
                  value={matchMinutes}
                  onChange={(event) => {
                    setMatchMinutes(event.target.value)
                  }}
                  onBlur={() => {
                    if (matchMinutes !== String(preview.matchMinutes)) void runPreview({ minutes: matchMinutes })
                  }}
                  data-testid="fixtures-minutes"
                />
              </div>
            </div>
            {preview.providerFailed ? (
              <Alert style="light" status="warning" data-testid="fixtures-provider-failed">
                {t('activities.fixtures.providerFailed')}
              </Alert>
            ) : null}
            <ul className="flex flex-col divide-y rounded-lg border" data-testid="fixtures-rows">
              {preview.rows.map((row) => {
                const fixture = row.fixture
                const when = row.target
                  ? formatWhen(row.target.startAt, locale, timeZone)
                  : fixture
                    ? `${fixture.date} ${fixture.time}`
                    : [row.raw?.date, row.raw?.time].filter(Boolean).join(' ')
                const teamsLine = fixture
                  ? `${fixture.home} – ${fixture.away}`
                  : [row.raw?.home, row.raw?.away].filter(Boolean).join(' – ')
                const note = rowNote(t, row, locale, timeZone)
                const keepId = `${id}-keep-${String(row.rowNo)}`
                return (
                  <li
                    key={row.rowNo}
                    className="flex items-start gap-3 p-3 md:items-center"
                    data-testid="fixtures-row"
                    data-classification={row.classification}
                    data-row={row.rowNo}
                  >
                    <div className="flex min-h-11 w-6 shrink-0 items-center">
                      {row.stamp ? (
                        <input
                          id={keepId}
                          type="checkbox"
                          className="size-5"
                          checked={keep.has(row.rowNo)}
                          onChange={(event) => {
                            const next = new Set(keep)
                            if (event.target.checked) next.add(row.rowNo)
                            else next.delete(row.rowNo)
                            setKeep(next)
                          }}
                          aria-label={t('activities.fixtures.keep', { row: row.rowNo, match: teamsLine })}
                          data-testid="fixtures-keep"
                        />
                      ) : null}
                    </div>
                    <div className="grid min-w-0 flex-1 gap-1 md:grid-cols-12 md:items-center md:gap-3">
                      <span className="text-sm font-medium md:col-span-3">
                        {t('activities.fixtures.row', { row: row.rowNo })} · {when}
                      </span>
                      <span className="break-words md:col-span-3">{teamsLine}</span>
                      <span className="md:col-span-2">
                        <StatusTag status={BADGE[row.classification] ?? 'neutral'}>
                          {t(`activities.fixtures.classification.${row.classification}`)}
                        </StatusTag>
                      </span>
                      <span className="text-muted-foreground text-sm break-words md:col-span-4">{note}</span>
                    </div>
                  </li>
                )
              })}
            </ul>
            {preview.notInFile.length > 0 ? (
              <section className="flex flex-col gap-1" data-testid="fixtures-not-in-file">
                <h3 className="font-medium">
                  {t('activities.fixtures.notInFile', { count: preview.notInFile.length })}
                </h3>
                <ul className="text-muted-foreground text-sm">
                  {preview.notInFile.map((match) => (
                    <li key={match.occurrenceId}>
                      {formatWhen(match.startAt, locale, timeZone)} · {match.name}
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </section>
        ) : null}
      </div>

      {stale ? (
        <Alert style="light" status="error" data-testid="fixtures-stale">
          <div className="flex flex-col gap-2">
            <span>{stale}</span>
            <Button type="button" variant="outline" className="min-h-11 self-start" onClick={() => void runPreview()}>
              {t('activities.fixtures.checkAgain')}
            </Button>
          </div>
        </Alert>
      ) : null}
      {failure ? (
        <Alert style="light" status="error" data-testid="fixtures-failure">
          {failure}
        </Alert>
      ) : null}

      {preview ? (
        <div className="bg-background sticky bottom-16 flex flex-wrap gap-2 border-t py-3 md:static md:border-0">
          <Button
            type="button"
            className="min-h-11"
            disabled={busy || keptCount === 0 || !preview.ourTeam || preview.providerFailed}
            onClick={() => void commit()}
            data-testid="fixtures-commit"
          >
            {t('activities.fixtures.commit', { count: keptCount })}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={() => {
              setPreview(null)
              setFile(null)
              setFileKey((current) => current + 1)
              setStale(null)
              setFailure(null)
            }}
            data-testid="fixtures-start-over"
          >
            {t('activities.fixtures.startOver')}
          </Button>
        </div>
      ) : null}
    </div>
  )
}

export function ClubFixturesPage() {
  const t = useT()
  return (
    <ActivitiesClubFrame skeleton="fields">
      {() => (
        <section className="flex flex-col gap-4" aria-labelledby="club-fixtures-heading">
          <h1 id="club-fixtures-heading" className="text-xl font-semibold">
            {t('activities.fixtures.title')}
          </h1>
          <p className="text-muted-foreground text-sm">{t('activities.fixtures.intro')}</p>
          <FixtureImport t={t} />
        </section>
      )}
    </ActivitiesClubFrame>
  )
}
