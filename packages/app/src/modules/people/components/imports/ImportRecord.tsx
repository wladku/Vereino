'use client'
// `/backend/people/imports/[id]` (club spec UI table, REQ-036, DD-38; #28): one import — its status and counts, every
// staged row with its classification (New / Matched / Review / Error, the problem's column but never its value), the
// review queue where the administrator matches a row without an identifier to an existing person, creates it or
// skips it, and the commit (disabled, with the reason, while a row waits for a decision) or the cancellation. Each
// row's group shows what becomes of it (#65): before the commit whether the name resolves to one group, after it the
// membership created, already existing or waiting with its reason; a committed import with waiting rows offers
// "Create memberships", which re-runs the commit for those rows only. Every write sends the record's lock token; a
// conflict is surfaced with the shared banner. While the commit runs, its progress job shows under the actions (#585).
// "Create all" and "Skip all" (#1796) decide every row still waiting for a decision at once, after a confirmation with
// the count; "Create all" leaves the rows marked "Possible match" for a manual decision, and the outcome lists them and
// the error rows the commit skips.
// "Undo import" (#2102) on a committed import removes what it created after a confirmation with the counts; a refusal
// lists its reasons by row, with a link to each person, and nothing changes. While the undo is possible, the committed
// line warns that inviting the families closes it (#2130).
import * as React from 'react'
import Link from 'next/link'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { DataTable } from '@open-mercato/ui/backend/DataTable'
import { AccessDeniedMessage, ErrorMessage, LoadingMessage, RecordNotFoundState } from '@open-mercato/ui/backend/detail'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { useConfirmDialog } from '@open-mercato/ui/backend/confirm-dialog'
import { surfaceRecordConflict } from '@open-mercato/ui/backend/conflicts'
import { apiCall, apiCallOrThrow, withScopedApiRequestHeaders } from '@open-mercato/ui/backend/utils/apiCall'
import { buildOptimisticLockHeader } from '@open-mercato/ui/backend/utils/optimisticLock'
import { Alert, AlertDescription } from '@open-mercato/ui/primitives/alert'
import { Button } from '@open-mercato/ui/primitives/button'
import { Progress } from '@open-mercato/ui/primitives/progress'
import { SegmentedControl, SegmentedControlItem } from '@open-mercato/ui/primitives/segmented-control'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { errorCodeOf } from '@vereino/core'
import { Notice, TableLoadError } from '@vereino/ui'
import { OWN_FORBIDDEN_STATE, errorMessage, type TableColumns, type Translate } from '../client-helpers'
import { useGrantedFeatures } from '../useGrantedFeatures'
import { MatchPersonDialog } from './MatchPersonDialog'
import {
  CLASSIFICATIONS,
  CLASSIFICATION_VARIANTS,
  IMPORTS_HREF,
  STATUS_VARIANTS,
  instantLabel,
  membershipState,
  rowProblem,
  valuesName,
  type ImportBulkOutcome,
  type ImportDecisionAction,
  type ImportRow,
  type ImportRowRow,
  type ImportUndoReason,
  type Paged,
} from './import-client'
import { StatusTag } from '@vereino/ui'

const PAGE_SIZE = 50
type Filter = 'all' | 'pending' | ImportRowRow['classification']
/** The filters whose rows include the ones waiting for a decision: the bulk actions show there (#1796). */
const BULK_FILTERS: readonly Filter[] = ['all', 'pending', 'review']
type BulkAction = ImportBulkOutcome['action']
type ImportLoad =
  { status: 'ok'; record: ImportRow } | { status: 'not_found' } | { status: 'denied' } | { status: 'unlinked' }
/** The record actions; "create memberships" re-runs the commit of a committed import (#65). */
type RecordAction = 'commit' | 'cancel' | 'createMemberships'
const ACTION_PATHS: Record<RecordAction, 'commit' | 'cancel'> = {
  commit: 'commit',
  cancel: 'cancel',
  createMemberships: 'commit',
}
const ACTION_FLASHES: Record<RecordAction, string> = {
  commit: 'people.imports.flash.committed',
  cancel: 'people.imports.flash.cancelled',
  createMemberships: 'people.imports.flash.membershipsCreated',
}

function SummaryTiles({ record, t }: { record: ImportRow; t: Translate }) {
  const keys =
    record.status === 'committed' || record.status === 'undone'
      ? ([
          'created',
          'updated',
          'linked',
          'skipped',
          'membershipsCreated',
          'membershipsExisting',
          'membershipsPending',
        ] as const)
      : (['new', 'matched', 'review', 'error'] as const)
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" data-testid="people-import-summary">
      {keys.map((key) => (
        <div
          key={key}
          className="flex flex-col gap-1 rounded-lg border p-3"
          data-testid={`people-import-summary-${key}`}
        >
          <dt className="text-muted-foreground text-sm">{t(`people.imports.summary.${key}`)}</dt>
          <dd className="text-2xl font-semibold">{record.summary[key] ?? 0}</dd>
        </div>
      ))}
    </dl>
  )
}

/** What the last bulk decision did (#1796): the rows decided, the ones left with a possible match, the error rows. */
function BulkOutcomeNotice({
  t,
  outcome,
  onShowErrors,
}: {
  t: Translate
  outcome: ImportBulkOutcome
  onShowErrors: () => void
}) {
  return (
    <Alert style="light" status="success" data-testid="people-import-bulk-outcome">
      <AlertDescription className="flex flex-col items-start gap-2">
        <span>{t(`people.imports.bulk.outcome.${outcome.action}`, { count: outcome.decided })}</span>
        {outcome.possibleMatchRowNos.length > 0 ? (
          <span data-testid="people-import-bulk-left">
            {t('people.imports.bulk.outcome.left', { rows: outcome.possibleMatchRowNos.join(', ') })}
          </span>
        ) : null}
        {outcome.errorRowCount > 0 ? (
          <span className="flex flex-wrap items-center gap-2" data-testid="people-import-bulk-errors">
            {t('people.imports.bulk.outcome.errors', { count: outcome.errorRowCount })}
            <Button type="button" size="sm" variant="outline" onClick={onShowErrors}>
              {t('people.imports.bulk.showErrors')}
            </Button>
          </span>
        ) : null}
      </AlertDescription>
    </Alert>
  )
}

/** The undo's refusals with a text of their own in the `people` catalog; anything else reads as a failed undo. */
const UNDO_ERROR_CODES = new Set(['import_not_committed', 'import_cancelled', 'import_undone', 'import_undo_blocked'])

/** A refused undo (#2102): the reasons the server listed (at most 50) and how many there are in all. */
type UndoBlocked = { reasons: ImportUndoReason[]; total: number }

/** The body of a refused undo, or null for any other answer. */
function undoBlockedOf(body: unknown): UndoBlocked | null {
  if (errorCodeOf(body) !== 'import_undo_blocked') return null
  const { reasons, total } = body as { reasons?: unknown; total?: unknown }
  const list = Array.isArray(reasons) ? (reasons as ImportUndoReason[]) : []
  return { reasons: list, total: typeof total === 'number' ? total : list.length }
}

/** Why the undo was refused: one line per reason, with the row and a link to the person. */
function UndoBlockedNotice({ t, blocked }: { t: Translate; blocked: UndoBlocked }) {
  const more = blocked.total - blocked.reasons.length
  return (
    <Alert style="light" status="error" data-testid="people-import-undo-blocked">
      <AlertDescription className="flex flex-col items-start gap-2">
        <span className="font-medium">{t('people.imports.undo.blocked.title')}</span>
        <span>{t('people.imports.undo.blocked.intro')}</span>
        <ul className="flex list-disc flex-col gap-1 pl-5">
          {blocked.reasons.map((reason, index) => (
            <li
              key={`${reason.code}-${reason.personId ?? ''}-${String(index)}`}
              data-testid="people-import-undo-reason"
            >
              {reason.rowNo ? `${t('people.imports.undo.blocked.row', { row: reason.rowNo })}: ` : null}
              {t(`people.imports.undo.reason.${reason.code}`, {
                module: reason.module ? t(`people.erasure.module.${reason.module}`, reason.module) : '',
              })}
              {reason.personId ? (
                <>
                  {' '}
                  <Link
                    href={`/backend/people/persons/${reason.personId}`}
                    className="underline underline-offset-2"
                    data-testid="people-import-undo-reason-person"
                  >
                    {t('people.imports.undo.blocked.person')}
                  </Link>
                </>
              ) : null}
            </li>
          ))}
        </ul>
        {more > 0 ? <span>{t('people.imports.undo.blocked.more', { count: more })}</span> : null}
      </AlertDescription>
    </Alert>
  )
}

/** The answer of `PUT /api/people/imports/{id}/rows/{rowId}`. */
type DecideRowResult = {
  id: string
  decision: ImportDecisionAction | null
  decisionPersonId: string | null
  updatedAt: string
}

/** The decided row as the server now holds it, until the rows are read again (#1795). */
function applyDecision(item: ImportRowRow, decided: DecideRowResult): ImportRowRow {
  if (item.id !== decided.id) return item
  const decisionPerson = decided.decisionPersonId
    ? item.decisionPerson?.personId === decided.decisionPersonId
      ? item.decisionPerson
      : { personId: decided.decisionPersonId, name: null }
    : null
  return { ...item, decision: decided.decision, decisionPerson, updatedAt: decided.updatedAt }
}

function decisionLabel(t: Translate, row: ImportRowRow): string {
  if (!row.decision) return row.needsDecision ? t('people.imports.rows.decisionNeeded') : t('people.common.empty')
  if (row.decision === 'match') {
    return t('people.imports.decisions.matchedTo', { name: row.decisionPerson?.name ?? t('people.common.empty') })
  }
  return t(`people.imports.decisions.${row.decision}`)
}

/** The commit's progress (#585): the rows written so far of the job, announced politely to screen readers. */
function CommitProgress({ t, progress }: { t: Translate; progress: ImportRow['commitProgress'] }) {
  const running = progress && progress.status !== 'failed' && progress.totalCount ? progress : null
  const text = running
    ? t('people.imports.record.committingRows', { processed: running.processedCount, total: running.totalCount ?? 0 })
    : t('people.imports.record.committing')
  return (
    <div className="flex w-full flex-col gap-1 sm:w-64" data-testid="people-import-commit-progress">
      <Progress value={running?.progressPercent ?? 0} max={100} aria-label={text} />
      <p className="text-muted-foreground text-sm" aria-live="polite">
        {text}
      </p>
    </div>
  )
}

export function ImportRecord({ id }: { id: string }) {
  const t = useT()
  const locale = useLocale()
  const features = useGrantedFeatures()
  const queryClient = useQueryClient()
  const { confirm, ConfirmDialogElement } = useConfirmDialog()
  const [filter, setFilter] = React.useState<Filter>('all')
  const [page, setPage] = React.useState(1)
  const [busy, setBusy] = React.useState(false)
  const [committing, setCommitting] = React.useState(false)
  const [matching, setMatching] = React.useState<ImportRowRow | null>(null)
  const [bulkOutcome, setBulkOutcome] = React.useState<ImportBulkOutcome | null>(null)
  const [undoBlocked, setUndoBlocked] = React.useState<UndoBlocked | null>(null)

  const recordQuery = useQuery({
    queryKey: ['people-import', id],
    queryFn: async (): Promise<ImportLoad> => {
      const call = await apiCall<ImportRow>(`/api/people/imports/${encodeURIComponent(id)}`, OWN_FORBIDDEN_STATE)
      if (call.status === 404) return { status: 'not_found' }
      // 403 `scope_unlinked`: the account is not linked to a person of this club (#76).
      if (call.status === 403) {
        return errorCodeOf(call.result) === 'scope_unlinked' ? { status: 'unlinked' } : { status: 'denied' }
      }
      if (!call.ok || !call.result) throw new Error(t('people.imports.errors.loadOne'))
      return { status: 'ok', record: call.result }
    },
  })
  // While the commit runs, its progress job (#585) is read from the import every 750 ms.
  const progressQuery = useQuery({
    queryKey: ['people-import-progress', id],
    enabled: committing,
    refetchInterval: committing ? 750 : false,
    queryFn: async (): Promise<ImportRow['commitProgress']> => {
      const call = await apiCall<ImportRow>(`/api/people/imports/${encodeURIComponent(id)}`)
      return call.ok ? (call.result?.commitProgress ?? null) : null
    },
  })
  const rowsQuery = useQuery({
    queryKey: ['people-import-rows', id, filter, page],
    enabled: recordQuery.data?.status === 'ok',
    queryFn: async () => {
      const params = new URLSearchParams({ page: String(page), pageSize: String(PAGE_SIZE) })
      if (filter === 'pending') params.set('pending', 'true')
      else if (filter !== 'all') params.set('classification', filter)
      const call = await apiCall<Paged<ImportRowRow>>(`/api/people/imports/${encodeURIComponent(id)}/rows?${params}`)
      if (!call.ok || !call.result) throw new Error(t('people.imports.errors.loadRows'))
      return call.result
    },
  })
  const refresh = React.useCallback(async () => {
    await Promise.all([recordQuery.refetch(), rowsQuery.refetch()])
  }, [recordQuery, rowsQuery])

  const record = recordQuery.data?.status === 'ok' ? recordQuery.data.record : null
  const open = record?.status === 'previewed'

  // A decision keeps every row action disabled until the rows are read again (#1795): the buttons used to come back
  // while the table still held the decided row with its old lock token, so a quick second click sent a stale token
  // and the server answered 409. The ref also refuses a second click that lands before React re-renders `busy`, and
  // the answer's new `updatedAt` goes into the cached row at once, so the row never holds a spent token.
  const deciding = React.useRef(false)
  const decide = React.useCallback(
    async (row: ImportRowRow, action: ImportDecisionAction, personId?: string) => {
      if (deciding.current) return
      deciding.current = true
      setBusy(true)
      try {
        const call = await withScopedApiRequestHeaders(buildOptimisticLockHeader(row.updatedAt), () =>
          apiCallOrThrow<DecideRowResult>(
            `/api/people/imports/${encodeURIComponent(id)}/rows/${encodeURIComponent(row.id)}`,
            {
              method: 'PUT',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify(personId ? { action, personId } : { action }),
            },
            { errorMessage: t('people.imports.errors.decide') },
          ),
        )
        const decided = call.result
        if (decided?.updatedAt) {
          queryClient.setQueriesData<Paged<ImportRowRow>>({ queryKey: ['people-import-rows', id] }, (current) =>
            current ? { ...current, items: current.items.map((item) => applyDecision(item, decided)) } : current,
          )
        }
        flash(t('people.imports.flash.decided', { row: row.rowNo }), 'success')
      } catch (error: unknown) {
        if (!surfaceRecordConflict(error, t, { onRefresh: () => void refresh() })) {
          flash(errorMessage(error, t('people.imports.errors.decide')), 'error')
        }
      } finally {
        try {
          await refresh()
        } finally {
          deciding.current = false
          setBusy(false)
        }
      }
    },
    [id, queryClient, refresh, t],
  )

  const columns = React.useMemo<TableColumns<ImportRowRow>>(
    () => [
      {
        id: 'rowNo',
        header: t('people.imports.rows.columns.rowNo'),
        enableSorting: false,
        meta: { priority: 1 },
        cell: ({ row }) => row.original.rowNo,
      },
      {
        id: 'classification',
        header: t('people.imports.rows.columns.classification'),
        enableSorting: false,
        meta: { priority: 1 },
        cell: ({ row }) => (
          <span data-testid={`people-import-row-${String(row.original.rowNo)}-classification`}>
            <StatusTag status={CLASSIFICATION_VARIANTS[row.original.classification]}>
              {t(`people.imports.classifications.${row.original.classification}`)}
            </StatusTag>
          </span>
        ),
      },
      {
        id: 'participant',
        header: t('people.imports.rows.columns.participant'),
        enableSorting: false,
        meta: { priority: 1 },
        cell: ({ row }) => {
          const participant = row.original.values?.persons.participant
          const name = valuesName(participant) || t('people.common.empty')
          // After the commit the name links to the person's record; it also gives a committed table, which has no
          // decision buttons, something to focus in its scroll region at 375 px (axe `scrollable-region-focusable`).
          return (
            <span className="flex flex-col">
              {row.original.participantPersonId ? (
                <Link
                  href={`/backend/people/persons/${row.original.participantPersonId}`}
                  className="underline underline-offset-2"
                  data-testid="people-import-row-person"
                >
                  {name}
                </Link>
              ) : (
                <span>{name}</span>
              )}
              {participant?.birthDate ? (
                <span className="text-muted-foreground text-xs">{participant.birthDate}</span>
              ) : null}
            </span>
          )
        },
      },
      {
        id: 'guardians',
        header: t('people.imports.rows.columns.guardians'),
        enableSorting: false,
        meta: { priority: 3 },
        cell: ({ row }) => {
          const persons = row.original.values?.persons
          const names = [valuesName(persons?.guardian1), valuesName(persons?.guardian2)].filter(Boolean)
          return names.length > 0 ? names.join(', ') : t('people.common.empty')
        },
      },
      {
        id: 'group',
        header: t('people.imports.rows.columns.group'),
        enableSorting: false,
        meta: { priority: 4 },
        cell: ({ row }) => {
          const group = row.original.values?.group ?? row.original.groupName
          if (!group) return t('people.common.empty')
          const state = membershipState(row.original)
          return (
            <span className="flex flex-col items-start gap-1">
              <span className="break-words">{group}</span>
              {state ? (
                <span data-testid={`people-import-row-${String(row.original.rowNo)}-membership`}>
                  <StatusTag status={state.variant}>{t(`people.imports.membership.${state.key}`)}</StatusTag>
                </span>
              ) : null}
            </span>
          )
        },
      },
      {
        id: 'problem',
        header: t('people.imports.rows.columns.problem'),
        enableSorting: false,
        meta: { priority: 2 },
        cell: ({ row }) => rowProblem(t, row.original) ?? t('people.common.empty'),
      },
      {
        id: 'decision',
        header: t('people.imports.rows.columns.decision'),
        enableSorting: false,
        meta: { priority: 2 },
        cell: ({ row }) => {
          const item = row.original
          const canDecide = open && item.classification !== 'error'
          return (
            <div className="flex flex-col gap-2" data-testid={`people-import-row-${String(item.rowNo)}-decision`}>
              <span className="text-sm">{decisionLabel(t, item)}</span>
              {item.possibleMatch ? (
                <span data-testid={`people-import-row-${String(item.rowNo)}-possible-match`}>
                  <StatusTag status="warning">{t('people.imports.rows.possibleMatch')}</StatusTag>
                </span>
              ) : null}
              {canDecide ? (
                <div className="flex flex-wrap gap-2">
                  {item.classification === 'review' ? (
                    <>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        data-testid={`people-import-row-${String(item.rowNo)}-match`}
                        onClick={() => {
                          setMatching(item)
                        }}
                      >
                        {t('people.imports.actions.match')}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy || item.decision === 'create'}
                        data-testid={`people-import-row-${String(item.rowNo)}-create`}
                        onClick={() => void decide(item, 'create')}
                      >
                        {t('people.imports.actions.create')}
                      </Button>
                    </>
                  ) : null}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy || item.decision === 'skip'}
                    data-testid={`people-import-row-${String(item.rowNo)}-skip`}
                    onClick={() => void decide(item, 'skip')}
                  >
                    {t('people.imports.actions.skip')}
                  </Button>
                </div>
              ) : null}
            </div>
          )
        },
      },
    ],
    [busy, decide, open, t],
  )

  if (recordQuery.isLoading) return <LoadingMessage label={t('people.imports.loading')} />
  if (recordQuery.error && !recordQuery.isFetching) return <ErrorMessage label={t('people.imports.errors.loadOne')} />
  const load = recordQuery.data
  if (!load || load.status === 'not_found') {
    return (
      <RecordNotFoundState
        label={t('people.imports.errors.notFound')}
        backHref={IMPORTS_HREF}
        backLabel={t('people.imports.actions.back')}
      />
    )
  }
  if (load.status === 'unlinked') return <AccessDeniedMessage label={t('foundation.errors.scope_unlinked')} />
  if (load.status === 'denied') return <AccessDeniedMessage label={t('people.imports.errors.denied')} />
  const current = load.record

  const runAction = async (action: RecordAction) => {
    const confirmed = await confirm({
      title: t(`people.imports.confirm.${action}.title`),
      text: t(`people.imports.confirm.${action}.text`),
      variant: action === 'cancel' ? 'destructive' : 'default',
      confirmText: t(`people.imports.actions.${action}`),
      cancelText: t('people.imports.confirm.back'),
    })
    if (!confirmed) return
    setBusy(true)
    if (action === 'commit') setCommitting(true)
    try {
      await withScopedApiRequestHeaders(buildOptimisticLockHeader(current.updatedAt), () =>
        apiCallOrThrow(
          `/api/people/imports/${encodeURIComponent(current.id)}/${ACTION_PATHS[action]}`,
          { method: 'POST' },
          { errorMessage: t(`people.imports.errors.${action}`) },
        ),
      )
      flash(t(ACTION_FLASHES[action]), 'success')
    } catch (error: unknown) {
      if (!surfaceRecordConflict(error, t, { onRefresh: () => void refresh() })) {
        const code = errorCodeOf(error)
        flash(code ? t(`people.errors.${code}`) : errorMessage(error, t(`people.imports.errors.${action}`)), 'error')
      }
    } finally {
      setCommitting(false)
      try {
        await refresh()
      } finally {
        setBusy(false)
      }
    }
  }

  const runUndo = async () => {
    const confirmed = await confirm({
      title: t('people.imports.confirm.undo.title'),
      text: t('people.imports.confirm.undo.text', {
        persons: current.summary.created ?? 0,
        links: current.summary.linked ?? 0,
        memberships: current.summary.membershipsCreated ?? 0,
      }),
      variant: 'destructive',
      confirmText: t('people.imports.actions.undo'),
      cancelText: t('people.imports.confirm.back'),
    })
    if (!confirmed) return
    setBusy(true)
    setUndoBlocked(null)
    try {
      const call = await withScopedApiRequestHeaders(buildOptimisticLockHeader(current.updatedAt), () =>
        apiCall<{ code?: string; reasons?: ImportUndoReason[]; total?: number }>(
          `/api/people/imports/${encodeURIComponent(current.id)}/undo`,
          { method: 'POST' },
        ),
      )
      if (call.ok) {
        flash(t('people.imports.flash.undone'), 'success')
        return
      }
      const blocked = undoBlockedOf(call.result)
      if (blocked) setUndoBlocked(blocked)
      const code = errorCodeOf(call.result)
      flash(code && UNDO_ERROR_CODES.has(code) ? t(`people.errors.${code}`) : t('people.imports.errors.undo'), 'error')
    } finally {
      try {
        await refresh()
      } finally {
        setBusy(false)
      }
    }
  }

  const pendingCount = open ? current.pendingDecisions : 0
  const possibleCount = Math.min(current.pendingPossibleMatches ?? 0, pendingCount)
  const creatable = pendingCount - possibleCount
  const errorCount = current.summary.error ?? 0

  const runBulk = async (action: BulkAction) => {
    const count = action === 'create' ? creatable : pendingCount
    const confirmed = await confirm({
      title: t(`people.imports.bulk.confirm.${action}.title`, { count }),
      text: [
        t(`people.imports.bulk.confirm.${action}.text`, { count }),
        action === 'create' && possibleCount > 0
          ? t('people.imports.bulk.confirm.create.left', { count: possibleCount })
          : null,
        errorCount > 0 ? t('people.imports.bulk.confirm.errors', { count: errorCount }) : null,
      ]
        .filter(Boolean)
        .join(' '),
      confirmText: t(`people.imports.bulk.${action}`, { count }),
      cancelText: t('people.imports.confirm.back'),
    })
    if (!confirmed) return
    setBusy(true)
    try {
      const call = await withScopedApiRequestHeaders(buildOptimisticLockHeader(current.updatedAt), () =>
        apiCallOrThrow<ImportBulkOutcome>(
          `/api/people/imports/${encodeURIComponent(current.id)}/decisions`,
          {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ action }),
          },
          { errorMessage: t('people.imports.errors.decide') },
        ),
      )
      const outcome = call.result
      if (outcome) {
        setBulkOutcome(outcome)
        // The rows left for a manual decision are the ones still listed under "Needs decision".
        if (outcome.possibleMatchRowNos.length > 0) {
          setFilter('pending')
          setPage(1)
        }
      }
      flash(t(`people.imports.bulk.outcome.${action}`, { count: outcome?.decided ?? 0 }), 'success')
    } catch (error: unknown) {
      if (!surfaceRecordConflict(error, t, { onRefresh: () => void refresh() })) {
        const code = errorCodeOf(error)
        flash(code ? t(`people.errors.${code}`) : errorMessage(error, t('people.imports.errors.decide')), 'error')
      }
    } finally {
      // The step moved the version of the import and of every decided row: keep the actions disabled until the
      // record and the rows are read again, so no click sends a spent lock token (#1795).
      try {
        await refresh()
      } finally {
        setBusy(false)
      }
    }
  }

  const rows = rowsQuery.data
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <header className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-2xl font-semibold break-words">
            {t('people.imports.record.title', { at: instantLabel(current.createdAt, locale) })}
          </h1>
          <span className="text-muted-foreground text-sm break-words">
            {t('people.imports.record.meta', {
              format: current.fileFormat.toUpperCase(),
              rows: current.rowCount,
              name: current.createdBy.name ?? t('people.common.empty'),
            })}
          </span>
          <span data-testid="people-import-status">
            <StatusTag status={STATUS_VARIANTS[current.status]}>
              {t(`people.imports.status.${current.status}`)}
            </StatusTag>
          </span>
        </div>
        {open ? (
          <div className="flex flex-col items-start gap-2 sm:items-end">
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                disabled={busy || current.pendingDecisions > 0}
                data-testid="people-import-commit"
                onClick={() => void runAction('commit')}
              >
                {t('people.imports.actions.commit')}
              </Button>
              <Button
                type="button"
                variant="destructive"
                disabled={busy}
                data-testid="people-import-cancel"
                onClick={() => void runAction('cancel')}
              >
                {t('people.imports.actions.cancel')}
              </Button>
            </div>
            {committing ? <CommitProgress t={t} progress={progressQuery.data ?? null} /> : null}
            {current.pendingDecisions > 0 ? (
              <p className="text-muted-foreground text-sm" data-testid="people-import-pending">
                {t('people.imports.record.pending', { count: current.pendingDecisions })}
              </p>
            ) : null}
          </div>
        ) : null}
        {current.status === 'committed' ? (
          <div className="flex flex-col items-start gap-2 sm:items-end">
            <div className="flex flex-wrap gap-2">
              {current.canCreateMemberships && (current.summary.membershipsPending ?? 0) > 0 ? (
                <Button
                  type="button"
                  disabled={busy}
                  data-testid="people-import-create-memberships"
                  onClick={() => void runAction('createMemberships')}
                >
                  {t('people.imports.actions.createMemberships')}
                </Button>
              ) : null}
              {current.purgedAt ? null : (
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  data-testid="people-import-undo"
                  onClick={() => void runUndo()}
                >
                  {t('people.imports.actions.undo')}
                </Button>
              )}
            </div>
            {(current.summary.membershipsPending ?? 0) > 0 ? (
              <p className="text-muted-foreground text-sm" data-testid="people-import-memberships-waiting">
                {t('people.imports.record.membershipsWaiting', { count: current.summary.membershipsPending ?? 0 })}
              </p>
            ) : null}
          </div>
        ) : null}
      </header>
      {current.status === 'committed' ? (
        <Alert style="light" status="success">
          <AlertDescription>
            {t('people.imports.record.committed', {
              name: current.committedBy?.name ?? t('people.common.empty'),
              at: instantLabel(current.committedAt, locale),
            })}
            {/* An invited guardian holds an account, which refuses the undo (#2130, gap analysis round 5, P56). */}
            {current.purgedAt ? null : (
              <>
                {' '}
                <span data-testid="people-import-invite-closes-undo">
                  {t('people.imports.record.inviteClosesUndo')}
                </span>
              </>
            )}
            {/* The next step after the import (family invitations spec DD-FI09; #1846). */}
            {features['people.accounts.manage'] ? (
              <>
                {' '}
                <Link
                  className="font-medium underline underline-offset-4"
                  href="/backend/people/invitations"
                  data-testid="people-import-invite-families"
                >
                  {t('people.invitations.bulk.fromImport')}
                </Link>
              </>
            ) : null}
          </AlertDescription>
        </Alert>
      ) : null}
      {undoBlocked && current.status === 'committed' ? <UndoBlockedNotice t={t} blocked={undoBlocked} /> : null}
      {current.status === 'undone' ? (
        <Notice>
          <AlertDescription data-testid="people-import-undone">
            {t('people.imports.record.undone', { at: instantLabel(current.cancelledAt, locale) })}
          </AlertDescription>
        </Notice>
      ) : null}
      {current.status === 'cancelled' ? (
        <Notice>
          <AlertDescription>
            {t('people.imports.record.cancelled', { at: instantLabel(current.cancelledAt, locale) })}
          </AlertDescription>
        </Notice>
      ) : null}
      {current.purgedAt ? (
        <Notice>
          <AlertDescription>
            {t('people.imports.record.purged', { at: instantLabel(current.purgedAt, locale) })}
          </AlertDescription>
        </Notice>
      ) : null}
      <SummaryTiles record={current} t={t} />
      <SegmentedControl
        aria-label={t('people.imports.rows.filter')}
        value={filter}
        className="max-w-full overflow-x-auto"
        onValueChange={(value) => {
          setFilter(value as Filter)
          setPage(1)
        }}
      >
        {(['all', 'pending', ...CLASSIFICATIONS] as const).map((value) => (
          <SegmentedControlItem key={value} value={value} data-testid={`people-import-filter-${value}`}>
            {t(`people.imports.filters.${value}`)}
          </SegmentedControlItem>
        ))}
      </SegmentedControl>
      {open && pendingCount > 0 && BULK_FILTERS.includes(filter) ? (
        <div
          className="flex flex-col gap-2 rounded-lg border p-3 sm:flex-row sm:items-center sm:justify-between"
          data-testid="people-import-bulk"
        >
          <p className="text-sm">
            {t('people.imports.bulk.summary', { count: pendingCount })}
            {possibleCount > 0 ? ` ${t('people.imports.bulk.possibleSummary', { count: possibleCount })}` : ''}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              disabled={busy || creatable === 0}
              data-testid="people-import-bulk-create"
              onClick={() => void runBulk('create')}
            >
              {t('people.imports.bulk.create', { count: creatable })}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              data-testid="people-import-bulk-skip"
              onClick={() => void runBulk('skip')}
            >
              {t('people.imports.bulk.skip', { count: pendingCount })}
            </Button>
          </div>
        </div>
      ) : null}
      {bulkOutcome && open ? (
        <BulkOutcomeNotice
          t={t}
          outcome={bulkOutcome}
          onShowErrors={() => {
            setFilter('error')
            setPage(1)
          }}
        />
      ) : null}
      <DataTable<ImportRowRow>
        title={t('people.imports.rows.title')}
        titleHeadingLevel={2}
        entityId="people:person_import_row"
        extensionTableId="people.import_rows"
        columns={columns}
        data={rows?.items ?? []}
        isLoading={rowsQuery.isLoading || (!rows && rowsQuery.isFetching)}
        error={
          rowsQuery.error && !rowsQuery.isFetching ? (
            <TableLoadError
              message={t('people.imports.errors.loadRows')}
              retryLabel={t('people.common.retry')}
              onRetry={() => void rowsQuery.refetch()}
            />
          ) : null
        }
        emptyState={<p className="text-muted-foreground text-sm">{t('people.imports.rows.empty')}</p>}
        pagination={{
          page,
          pageSize: PAGE_SIZE,
          total: rows?.total ?? 0,
          totalPages: rows?.totalPages ?? 0,
          onPageChange: setPage,
        }}
      />
      {matching ? (
        <MatchPersonDialog
          row={matching}
          onClose={() => {
            setMatching(null)
          }}
          onChoose={async (personId) => {
            const row = matching
            setMatching(null)
            await decide(row, 'match', personId)
          }}
        />
      ) : null}
      {ConfirmDialogElement}
    </div>
  )
}
