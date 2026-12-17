'use client'
// The status table of a published document in the panel editor (participation declarations spec *UI and Interaction
// Contracts*, J-PD01, *Domain Vocabulary* → Current, No confirmer; REQ-PD06; #1697): who in the document's scope has a
// current confirmation, is missing one, or has nobody who may confirm, from `GET /api/club_documents/status`. Filters:
// section (club-wide documents) and group (club- and section-wide), and the state; a summary of today's counts above
// the table. A confirmed row links to the printable confirmation in a new tab. Phase 2 (#1698, REQ-PD09): on a
// published document a missing or no-confirmer row offers "Record paper" (`PaperDialog`).
import * as React from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { Button } from '@open-mercato/ui/primitives/button'
import { DataTable } from '@open-mercato/ui/backend/DataTable'
import type { FilterDef, FilterValues } from '@open-mercato/ui/backend/FilterOverlay'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { StatusTag, TableLoadError, browserTimeZone, useClubTimeZone } from '@vereino/ui'
import type { ScopeKind } from '../../lib/documents'
import { PaperDialog } from './PaperDialog'
import {
  DOCUMENTS_KEY,
  STATUS_KEY,
  STATUS_STATES,
  confirmationPrintHref,
  groupOptions,
  instantLabel,
  readStatus,
  sectionOptions,
  stateTag,
  type StatusRow,
  type TableColumns,
  type Translate,
  type VersionRow,
} from './panel-client'

const PAGE_SIZE = 50

function buildColumns(
  t: Translate,
  locale: string,
  timeZone: string,
  onRecordPaper: ((row: StatusRow) => void) | null,
): TableColumns<StatusRow> {
  const empty = t('club_documents.panel.noValue')
  const columns: TableColumns<StatusRow> = [
    {
      id: 'name',
      header: t('club_documents.panel.statusTable.columns.name'),
      enableSorting: false,
      meta: { priority: 1 },
      cell: ({ row }) => <span className="font-medium">{row.original.displayName ?? empty}</span>,
    },
    {
      id: 'groups',
      header: t('club_documents.panel.statusTable.columns.groups'),
      enableSorting: false,
      meta: { priority: 3 },
      cell: ({ row }) =>
        row.original.groups.length > 0 ? row.original.groups.map((group) => group.name).join(', ') : empty,
    },
    {
      id: 'state',
      header: t('club_documents.panel.statusTable.columns.state'),
      enableSorting: false,
      meta: { priority: 1 },
      cell: ({ row }) => (
        <StatusTag status={stateTag(row.original.state)}>
          {t(`club_documents.panel.state.${row.original.state}`)}
        </StatusTag>
      ),
    },
    {
      id: 'confirmedAt',
      header: t('club_documents.panel.statusTable.columns.confirmedAt'),
      enableSorting: false,
      meta: { priority: 2 },
      cell: ({ row }) => {
        const { confirmationId, confirmedAt } = row.original
        if (!confirmationId || !confirmedAt) return empty
        return (
          <a
            href={confirmationPrintHref(confirmationId)}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary underline-offset-4 hover:underline"
            data-testid={`club-documents-status-print-${row.original.personId}`}
            onClick={(event) => {
              event.stopPropagation()
            }}
          >
            {instantLabel(confirmedAt, locale, timeZone)}
            <span className="sr-only">{` ${t('club_documents.panel.statusTable.printConfirmation')}`}</span>
          </a>
        )
      },
    },
    {
      id: 'by',
      header: t('club_documents.panel.statusTable.columns.by'),
      enableSorting: false,
      meta: { priority: 3 },
      cell: ({ row }) => row.original.confirmedByName ?? empty,
    },
    {
      id: 'version',
      header: t('club_documents.panel.statusTable.columns.version'),
      enableSorting: false,
      meta: { priority: 4 },
      cell: ({ row }) =>
        row.original.versionNumber === null
          ? empty
          : t('club_documents.panel.version.number', { number: row.original.versionNumber }),
    },
  ]
  if (onRecordPaper) {
    columns.push({
      id: 'actions',
      header: t('club_documents.panel.statusTable.columns.actions'),
      enableSorting: false,
      meta: { priority: 1 },
      cell: ({ row }) =>
        row.original.state === 'confirmed' ? null : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid={`club-documents-status-paper-${row.original.personId}`}
            aria-label={t('club_documents.panel.paper.openFor', {
              name: row.original.displayName ?? empty,
            })}
            onClick={(event) => {
              event.stopPropagation()
              onRecordPaper(row.original)
            }}
          >
            {t('club_documents.panel.paper.open')}
          </Button>
        ),
    })
  }
  return columns
}

function filterParams(values: FilterValues): Record<string, string> {
  const params: Record<string, string> = {}
  for (const key of ['sectionId', 'groupId', 'state'] as const) {
    const value: unknown = values[key]
    if (typeof value === 'string' && value) params[key] = value
  }
  return params
}

export function DocumentStatusTable({
  documentId,
  scopeKind,
  sectionId,
  paper,
}: {
  documentId: string
  scopeKind: ScopeKind
  sectionId: string | null
  /** The document's versions, when it is published and staff may record paper confirmations. */
  paper: { versions: VersionRow[]; currentVersionId: string | null } | null
}) {
  const t = useT()
  const queryClient = useQueryClient()
  const [paperRow, setPaperRow] = React.useState<StatusRow | null>(null)
  const [paperOpen, setPaperOpen] = React.useState(false)
  // A new key per opening starts the dialog fresh (today, the current version, nobody named).
  const [paperKey, setPaperKey] = React.useState(0)
  const locale = useLocale()
  const timeZone = useClubTimeZone() ?? browserTimeZone()
  const headingId = React.useId()
  const [filters, setFilters] = React.useState<FilterValues>({})
  const [page, setPage] = React.useState(1)
  const params = filterParams(filters)

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: [STATUS_KEY, documentId, params, page],
    queryFn: () => readStatus({ documentId, ...params, page, pageSize: PAGE_SIZE }),
  })

  const canRecordPaper = paper !== null && paper.versions.length > 0
  const columns = React.useMemo(
    () =>
      buildColumns(
        t,
        locale,
        timeZone,
        canRecordPaper
          ? (row) => {
              setPaperRow(row)
              setPaperKey((current) => current + 1)
              setPaperOpen(true)
            }
          : null,
      ),
    [t, locale, timeZone, canRecordPaper],
  )
  const filterDefs = React.useMemo<FilterDef[]>(() => {
    const defs: FilterDef[] = []
    if (scopeKind === 'club') {
      defs.push({
        id: 'sectionId',
        label: t('club_documents.panel.statusTable.filters.section'),
        type: 'select',
        loadOptions: () => sectionOptions(),
      })
    }
    if (scopeKind !== 'group') {
      defs.push({
        id: 'groupId',
        label: t('club_documents.panel.statusTable.filters.group'),
        type: 'select',
        loadOptions: () => groupOptions(scopeKind === 'section' ? sectionId : null),
      })
    }
    defs.push({
      id: 'state',
      label: t('club_documents.panel.statusTable.filters.state'),
      type: 'select',
      options: STATUS_STATES.map((state) => ({ value: state, label: t(`club_documents.panel.state.${state}`) })),
    })
    return defs
  }, [t, scopeKind, sectionId])

  const counts = data?.counts
  const filtered = Object.keys(params).length > 0

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3" data-testid="club-documents-status">
      <h2 id={headingId} className="text-lg font-semibold">
        {t('club_documents.panel.statusTable.title')}
      </h2>
      {counts ? (
        <p className="text-sm" data-testid="club-documents-status-counts">
          {t('club_documents.panel.statusTable.counts', {
            inScope: counts.inScope,
            confirmed: counts.confirmed,
            missing: counts.missing,
            noConfirmer: counts.no_confirmer,
          })}
        </p>
      ) : null}
      {/* `embedded` drops the platform's scroll wrapper: the table scrolls here on a phone instead of the page
      (`relative` keeps the absolute `sr-only` texts of its links inside the scroll box). */}
      <div className="relative overflow-x-auto" data-testid="club-documents-status-table">
        <DataTable<StatusRow>
          embedded
          entityId="club_documents:status"
          extensionTableId="club_documents.status"
          columns={columns}
          data={data?.items ?? []}
          isLoading={isLoading}
          error={
            error ? (
              <TableLoadError
                message={t('club_documents.panel.statusTable.errors.load')}
                retryLabel={t('club_documents.panel.actions.retry')}
                onRetry={() => void refetch()}
              />
            ) : null
          }
          emptyState={
            <p className="text-muted-foreground text-sm" data-testid="club-documents-status-empty">
              {filtered
                ? t('club_documents.panel.statusTable.emptyFiltered')
                : t('club_documents.panel.statusTable.empty')}
            </p>
          }
          filters={filterDefs}
          filterValues={filters}
          onFiltersApply={(values: FilterValues) => {
            setFilters(values)
            setPage(1)
          }}
          onFiltersClear={() => {
            setFilters({})
            setPage(1)
          }}
          pagination={{
            page,
            pageSize: PAGE_SIZE,
            total: data?.total ?? 0,
            totalPages: data?.totalPages ?? 0,
            onPageChange: setPage,
          }}
        />
      </div>
      {paper && paperRow ? (
        <PaperDialog
          key={paperKey}
          documentId={documentId}
          row={paperRow}
          versions={paper.versions}
          currentVersionId={paper.currentVersionId}
          timeZone={timeZone}
          open={paperOpen}
          onOpenChange={setPaperOpen}
          onRecorded={async () => {
            flash(
              t('club_documents.panel.paper.recorded', {
                name: paperRow.displayName ?? t('club_documents.panel.noValue'),
              }),
              'success',
            )
            await Promise.all([
              queryClient.invalidateQueries({ queryKey: [STATUS_KEY, documentId] }),
              queryClient.invalidateQueries({ queryKey: [DOCUMENTS_KEY] }),
            ])
          }}
        />
      ) : null}
    </section>
  )
}
