'use client'
// `/backend/operator/pilots/[id]` (pilot register spec *UI* → Club pilot, REQ-PR04, REQ-PR05; #993): one club's dates,
// status, first paid month, price guarantee and note; the monthly counts with their tier (#994); the actions Mark as paid, Extend, Mark as ended and Edit (each in
// a dialog with a reason); and the history of changes (who, when, what, why). States: loading, not found, error with
// retry, no access, configuration missing. At 375 px the actions stack under the summary. The operator usage statistics
// (#1400) add the "Staging pilot" badge and the action that marks a not counted row as one (or removes the mark).
import * as React from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@open-mercato/ui/primitives/button'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { Notice, StatusTag, TableLoadError } from '@vereino/ui'
import { deleteClubCommands } from '../lib/lapse'
import { actionAllowed } from '../lib/status'
import { PilotActionDialog } from './PilotActionDialog'
import { StagingPilotDialog } from './StagingPilotDialog'
import { PilotStatusTag } from './PilotsTable'
import {
  LAPSE_TONES,
  PILOTS_HREF,
  errorStatus,
  formatDay,
  formatMonth,
  readHistory,
  readPilot,
  type PilotAction,
  type PilotDetail,
  type PilotHistory,
  type SnapshotView,
} from './pilot-client'

type Translate = ReturnType<typeof useT>

const ACTIONS: { action: PilotAction; allowed: (pilot: PilotDetail) => boolean; variant: 'default' | 'outline' }[] = [
  { action: 'mark-paid', allowed: (pilot) => actionAllowed('mark_paid', pilot.status), variant: 'default' },
  { action: 'extend', allowed: (pilot) => actionAllowed('extend', pilot.status), variant: 'outline' },
  { action: 'end', allowed: (pilot) => actionAllowed('end', pilot.status), variant: 'outline' },
  { action: 'edit', allowed: () => true, variant: 'outline' },
]

function Fact({ label, value, testId }: { label: string; value: React.ReactNode; testId?: string }) {
  return (
    <div className="grid gap-0.5">
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="text-sm" data-testid={testId}>
        {value}
      </dd>
    </div>
  )
}

function changeValue(field: string, value: unknown, t: Translate, locale: string): string {
  if (value === null || value === undefined || value === '') return '—'
  if (field === 'status' && typeof value === 'string') return t(`pilot_register.status.${value}`)
  if (field === 'lapseStage' && typeof value === 'string') return t(`pilot_register.lapse.stage.${value}`)
  if (field === 'counted' || field === 'stagingPilot')
    return t(value === true ? 'pilot_register.common.yes' : 'pilot_register.common.no')
  if (field === 'firstPaidMonth' && typeof value === 'string') return formatMonth(value, locale)
  if ((field === 'startDate' || field === 'endDate' || field === 'lapseStartedOn') && typeof value === 'string')
    return formatDay(value, locale)
  if (field === 'clubDeletedAt' && typeof value === 'string') return new Date(value).toLocaleString(locale)
  return typeof value === 'number' ? String(value) : JSON.stringify(value)
}

/** Phase 4 (#1027): the lapse of an undecided club, its dates and, once due, the operator's deletion commands. */
function LapseSection({ row, t, locale }: { row: PilotDetail; t: Translate; locale: string }) {
  const commands = row.lapseStage === 'due_for_deletion' ? deleteClubCommands(row.clubSlug) : null
  return (
    <section className="grid gap-3" aria-labelledby="pilot-lapse-title" data-testid="pilot-lapse">
      <h2 id="pilot-lapse-title" className="flex flex-wrap items-center gap-2 text-base font-semibold">
        {t('pilot_register.lapse.title')}
        {row.lapseStage ? (
          <StatusTag status={LAPSE_TONES[row.lapseStage]} data-testid="pilot-lapse-stage">
            {t(`pilot_register.lapse.stage.${row.lapseStage}`)}
          </StatusTag>
        ) : null}
      </h2>
      <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Fact label={t('pilot_register.lapse.startedOn')} value={formatDay(row.lapseStartedOn, locale)} />
        <Fact label={t('pilot_register.lapse.readOnlyFrom')} value={formatDay(row.readOnlyFrom, locale)} />
        <Fact
          label={t('pilot_register.lapse.deletionDate')}
          value={formatDay(row.deletionDate, locale)}
          testId="pilot-lapse-deletion-date"
        />
      </dl>
      <p className="text-muted-foreground text-sm">{t('pilot_register.lapse.restore')}</p>
      {commands ? (
        <div className="grid gap-2" data-testid="pilot-lapse-commands">
          <p className="text-sm">{t('pilot_register.lapse.deleteSteps')}</p>
          <pre className="bg-muted overflow-x-auto rounded-md p-3 text-xs">
            <code>{`${commands.dryRun}\n${commands.delete}`}</code>
          </pre>
        </div>
      ) : null}
    </section>
  )
}

function SnapshotList({ snapshots, t, locale }: { snapshots: SnapshotView[]; t: Translate; locale: string }) {
  if (snapshots.length === 0) {
    return (
      <p className="text-muted-foreground text-sm" data-testid="pilot-snapshots-empty">
        {t('pilot_register.snapshots.empty')}
      </p>
    )
  }
  return (
    <table className="w-full max-w-xl text-sm" data-testid="pilot-snapshots">
      <thead>
        <tr className="text-muted-foreground border-border border-b text-left text-xs">
          <th scope="col" className="py-2 pr-4 font-medium">
            {t('pilot_register.snapshots.month')}
          </th>
          <th scope="col" className="py-2 pr-4 text-right font-medium">
            {t('pilot_register.snapshots.activePlayers')}
          </th>
          <th scope="col" className="py-2 font-medium">
            {t('pilot_register.snapshots.tier')}
          </th>
        </tr>
      </thead>
      <tbody>
        {snapshots.map((snapshot) => (
          <tr key={snapshot.month} className="border-border border-b last:border-b-0" data-testid="pilot-snapshot">
            <td className="py-2 pr-4">{formatMonth(snapshot.month, locale)}</td>
            <td className="py-2 pr-4 text-right tabular-nums">{snapshot.activePlayers}</td>
            <td className="py-2">{snapshot.tierLabel ?? '—'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function HistoryList({ history, t, locale }: { history: PilotHistory; t: Translate; locale: string }) {
  if (history.items.length === 0) {
    return <p className="text-muted-foreground text-sm">{t('pilot_register.history.empty')}</p>
  }
  return (
    <ol className="grid gap-3" data-testid="pilot-history">
      {history.items.map((entry) => (
        <li
          key={entry.id}
          className="border-border grid gap-1 border-b pb-3 text-sm last:border-b-0"
          data-testid="pilot-history-entry"
        >
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span className="font-medium">{t(`pilot_register.history.actions.${entry.action}`, entry.action)}</span>
            <span className="text-muted-foreground text-xs">
              {new Date(entry.createdAt).toLocaleString(locale)} · {entry.actor ?? t('pilot_register.history.system')}
            </span>
          </div>
          {entry.changes.length > 0 ? (
            <ul className="text-muted-foreground grid gap-0.5">
              {entry.changes.map((change) => (
                <li key={change.field}>
                  {t(`pilot_register.history.fields.${change.field}`)}
                  {change.field === 'note'
                    ? ` · ${t('pilot_register.history.noteChanged')}`
                    : `: ${changeValue(change.field, change.before, t, locale)} → ${changeValue(change.field, change.after, t, locale)}`}
                </li>
              ))}
            </ul>
          ) : null}
          {entry.reason ? (
            <p data-testid="pilot-history-reason">
              {t('pilot_register.history.reason')}: „{entry.reason}”
            </p>
          ) : null}
        </li>
      ))}
    </ol>
  )
}

export function PilotDetailView({ id }: { id: string }) {
  const t = useT()
  const locale = useLocale()
  const [action, setAction] = React.useState<PilotAction | null>(null)
  const [stagingOpen, setStagingOpen] = React.useState(false)
  const pilot = useQuery({ queryKey: ['pilot_register-pilot', id], queryFn: () => readPilot(id), retry: false })
  const history = useQuery({
    queryKey: ['pilot_register-history', id],
    queryFn: () => readHistory(id, 1),
    retry: false,
  })
  const reload = async () => {
    await Promise.all([pilot.refetch(), history.refetch()])
  }

  if (pilot.isLoading) {
    return (
      <p className="text-muted-foreground text-sm" role="status">
        {t('pilot_register.loading')}
      </p>
    )
  }
  if (pilot.data === null) {
    return (
      <Notice data-testid="pilots-no-access">
        <p>{t('pilot_register.noAccess')}</p>
      </Notice>
    )
  }
  const status = errorStatus(pilot.error)
  if (status === 404) {
    return (
      <Notice data-testid="pilot-not-found">
        <p>{t('pilot_register.errors.pilot_not_found')}</p>
        <Link className="underline underline-offset-4" href={PILOTS_HREF}>
          {t('pilot_register.backToList')}
        </Link>
      </Notice>
    )
  }
  if (status === 503) {
    return (
      <Notice data-testid="pilots-configuration-missing">
        <p>{t('pilot_register.errors.configuration_missing')}</p>
      </Notice>
    )
  }
  if (pilot.error || !pilot.data) {
    return (
      <TableLoadError
        message={t('pilot_register.errors.load')}
        retryLabel={t('pilot_register.common.retry')}
        onRetry={() => void pilot.refetch()}
      />
    )
  }
  const row = pilot.data
  return (
    <div className="grid gap-6" data-testid="pilot-detail">
      <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div className="grid gap-1">
          <Link className="text-muted-foreground text-sm underline-offset-4 hover:underline" href={PILOTS_HREF}>
            {t('pilot_register.backToList')}
          </Link>
          <h1 className="text-xl font-semibold">
            {row.clubName}
            {row.clubSlug ? (
              <span className="text-muted-foreground ml-2 text-base font-normal">({row.clubSlug})</span>
            ) : null}
          </h1>
          <div className="flex flex-wrap items-center gap-2">
            <PilotStatusTag status={row.status} t={t} />
            {row.counted ? null : (
              <span className="text-muted-foreground text-sm">{t('pilot_register.notCounted')}</span>
            )}
            {row.stagingPilot ? (
              <StatusTag status="info" data-testid="pilot-staging-pilot">
                {t('pilot_register.stagingPilot.badge')}
              </StatusTag>
            ) : null}
          </div>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap" data-testid="pilot-actions">
          {ACTIONS.filter((entry) => entry.allowed(row)).map((entry) => (
            <Button
              key={entry.action}
              type="button"
              variant={entry.variant}
              data-testid={`pilot-action-${entry.action}`}
              onClick={() => {
                setAction(entry.action)
              }}
            >
              {t(`pilot_register.actions.${entry.action}.open`)}
            </Button>
          ))}
          {row.stagingPilot || row.stagingPilotAllowed ? (
            <Button
              type="button"
              variant="outline"
              data-testid="pilot-action-staging-pilot"
              onClick={() => {
                setStagingOpen(true)
              }}
            >
              {t(
                row.stagingPilot ? 'pilot_register.stagingPilot.unmark.open' : 'pilot_register.stagingPilot.mark.open',
              )}
            </Button>
          ) : null}
        </div>
      </div>
      <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Fact
          label={t('pilot_register.fields.startDate')}
          value={formatDay(row.startDate, locale)}
          testId="pilot-start"
        />
        <Fact
          label={t('pilot_register.fields.lengthMonths')}
          value={t('pilot_register.monthsCount', { count: row.lengthMonths })}
          testId="pilot-length"
        />
        <Fact
          label={t('pilot_register.fields.endDate')}
          value={
            row.daysLeft === null
              ? formatDay(row.endDate, locale)
              : `${formatDay(row.endDate, locale)} (${t('pilot_register.daysLeft', { count: row.daysLeft })})`
          }
          testId="pilot-end"
        />
        <Fact
          label={t('pilot_register.fields.firstPaidMonth')}
          value={formatMonth(row.firstPaidMonth, locale)}
          testId="pilot-first-paid-month"
        />
        <Fact
          label={t('pilot_register.fields.priceGuaranteedUntil')}
          value={formatDay(row.priceGuaranteedUntil, locale)}
          testId="pilot-price-guaranteed"
        />
        <Fact label={t('pilot_register.fields.agreedTier')} value={row.agreedTierLabel ?? '—'} />
        <Fact
          label={t('pilot_register.fields.latestCount')}
          value={row.latestCount === null ? '—' : `${String(row.latestCount)} (${row.latestTier ?? '—'})`}
          testId="pilot-latest-count"
        />
        <Fact label={t('pilot_register.fields.note')} value={row.note ?? '—'} testId="pilot-note" />
      </dl>
      {row.lapseStage ? <LapseSection row={row} t={t} locale={locale} /> : null}
      <section className="grid gap-3" aria-labelledby="pilot-snapshots-title">
        <h2 id="pilot-snapshots-title" className="text-base font-semibold">
          {t('pilot_register.snapshots.title')}
        </h2>
        <p className="text-muted-foreground text-xs">{t('pilot_register.snapshots.definition')}</p>
        <SnapshotList snapshots={row.snapshots} t={t} locale={locale} />
      </section>
      <section className="grid gap-3" aria-labelledby="pilot-history-title">
        <h2 id="pilot-history-title" className="text-base font-semibold">
          {t('pilot_register.history.title')}
        </h2>
        {history.data ? (
          <HistoryList history={history.data} t={t} locale={locale} />
        ) : history.error ? (
          <TableLoadError
            message={t('pilot_register.history.error')}
            retryLabel={t('pilot_register.common.retry')}
            onRetry={() => void history.refetch()}
          />
        ) : (
          <p className="text-muted-foreground text-sm" role="status">
            {t('pilot_register.loading')}
          </p>
        )}
      </section>
      <StagingPilotDialog
        open={stagingOpen}
        pilot={row}
        onClose={() => {
          setStagingOpen(false)
        }}
        onChanged={reload}
      />
      <PilotActionDialog
        action={action}
        pilot={row}
        onClose={() => {
          setAction(null)
        }}
        onChanged={reload}
      />
    </div>
  )
}
