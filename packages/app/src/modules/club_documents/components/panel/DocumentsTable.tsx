'use client'
// `/backend/club/documents` (participation declarations spec *UI and Interaction Contracts*, J-PD01 step 1; REQ-PD01;
// #1697): the club's documents — kind, title, scope, current version, status and today's confirmed / in-scope count —
// filtered by kind, scope kind and status, with "New document" and an empty state that offers it. A row opens the
// document's editor.
import * as React from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { DataTable } from '@open-mercato/ui/backend/DataTable'
import type { FilterDef, FilterValues } from '@open-mercato/ui/backend/FilterOverlay'
import { RowActions } from '@open-mercato/ui/backend/RowActions'
import { EmptyState } from '@open-mercato/ui/backend/EmptyState'
import { Button } from '@open-mercato/ui/primitives/button'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { useOrganizationScopeVersion } from '@open-mercato/shared/lib/frontend/useOrganizationScope'
import { StatusTag, TableLoadError } from '@vereino/ui'
import { DOCUMENT_KINDS, DOCUMENT_STATUSES, SCOPE_KINDS } from '../../lib/documents'
import {
  DOCUMENTS_KEY,
  LIST_HREF,
  documentStatusTag,
  kindLabel,
  listDocuments,
  scopeLabel,
  type DocumentRow,
  type TableColumns,
  type Translate,
} from './panel-client'

const PAGE_SIZE = 50

function buildColumns(t: Translate): TableColumns<DocumentRow> {
  return [
    {
      accessorKey: 'title',
      header: t('club_documents.panel.columns.title'),
      enableSorting: false,
      meta: { priority: 1 },
      cell: ({ row }) => (
        <span className="font-medium" data-testid={`club-documents-row-${row.original.id}`}>
          {row.original.title}
        </span>
      ),
    },
    {
      accessorKey: 'kind',
      header: t('club_documents.panel.columns.kind'),
      enableSorting: false,
      meta: { priority: 2 },
      cell: ({ row }) => kindLabel(t, row.original.kind),
    },
    {
      id: 'scope',
      header: t('club_documents.panel.columns.scope'),
      enableSorting: false,
      meta: { priority: 2 },
      cell: ({ row }) => scopeLabel(t, row.original),
    },
    {
      id: 'version',
      header: t('club_documents.panel.columns.version'),
      enableSorting: false,
      meta: { priority: 3 },
      cell: ({ row }) =>
        row.original.currentVersionNumber === null ? (
          <span className="text-muted-foreground">{t('club_documents.panel.version.none')}</span>
        ) : (
          <span className="tabular-nums">
            {t('club_documents.panel.version.number', { number: row.original.currentVersionNumber })}
          </span>
        ),
    },
    {
      accessorKey: 'status',
      header: t('club_documents.panel.columns.status'),
      enableSorting: false,
      meta: { priority: 1 },
      cell: ({ row }) => (
        <StatusTag status={documentStatusTag(row.original.status)}>
          {t(`club_documents.panel.status.${row.original.status}`)}
        </StatusTag>
      ),
    },
    {
      id: 'confirmed',
      header: t('club_documents.panel.columns.confirmed'),
      enableSorting: false,
      meta: { priority: 2 },
      cell: ({ row }) =>
        row.original.status === 'draft' ? (
          <span className="text-muted-foreground tabular-nums">
            {t('club_documents.panel.confirmed.draft', { inScope: row.original.inScopeCount })}
          </span>
        ) : (
          <span className="tabular-nums" data-testid={`club-documents-confirmed-${row.original.id}`}>
            {t('club_documents.panel.confirmed.counts', {
              confirmed: row.original.confirmedCount,
              inScope: row.original.inScopeCount,
            })}
          </span>
        ),
    },
  ]
}

function filterParams(values: FilterValues): Record<string, string> {
  const params: Record<string, string> = {}
  for (const key of ['kind', 'scopeKind', 'status'] as const) {
    const value: unknown = values[key]
    if (typeof value === 'string' && value) params[key] = value
  }
  return params
}

export function DocumentsTable() {
  const t = useT()
  const router = useRouter()
  const scopeVersion = useOrganizationScopeVersion()
  const [filters, setFilters] = React.useState<FilterValues>({})
  const [page, setPage] = React.useState(1)
  const params = filterParams(filters)

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: [DOCUMENTS_KEY, params, page, scopeVersion],
    queryFn: () => listDocuments({ ...params, page, pageSize: PAGE_SIZE }),
  })

  const columns = React.useMemo(() => buildColumns(t), [t])
  const filterDefs = React.useMemo<FilterDef[]>(
    () => [
      {
        id: 'kind',
        label: t('club_documents.panel.columns.kind'),
        type: 'select',
        options: DOCUMENT_KINDS.map((kind) => ({ value: kind, label: kindLabel(t, kind) })),
      },
      {
        id: 'scopeKind',
        label: t('club_documents.panel.columns.scope'),
        type: 'select',
        options: SCOPE_KINDS.map((kind) => ({ value: kind, label: t(`club_documents.panel.scopeKind.${kind}`) })),
      },
      {
        id: 'status',
        label: t('club_documents.panel.columns.status'),
        type: 'select',
        options: DOCUMENT_STATUSES.map((status) => ({
          value: status,
          label: t(`club_documents.panel.status.${status}`),
        })),
      },
    ],
    [t],
  )
  const filtered = Object.keys(params).length > 0
  const createButton = (
    <Button asChild>
      <Link href={`${LIST_HREF}/create`} data-testid="club-documents-create">
        {t('club_documents.panel.actions.create')}
      </Link>
    </Button>
  )

  return (
    <div data-testid="club-documents-list">
      <DataTable<DocumentRow>
        title={t('club_documents.panel.title')}
        titleHeadingLevel={1}
        entityId="club_documents:document"
        extensionTableId="club_documents.documents"
        actions={createButton}
        columns={columns}
        data={data?.items ?? []}
        isLoading={isLoading}
        error={
          error ? (
            <TableLoadError
              message={t('club_documents.panel.errors.load')}
              retryLabel={t('club_documents.panel.actions.retry')}
              onRetry={() => void refetch()}
            />
          ) : null
        }
        emptyState={
          filtered ? (
            <p className="text-muted-foreground text-sm" data-testid="club-documents-empty-filtered">
              {t('club_documents.panel.emptyFiltered')}
            </p>
          ) : (
            <div data-testid="club-documents-empty">
              <EmptyState
                title={t('club_documents.panel.empty')}
                description={t('club_documents.panel.emptyHelp')}
                actions={createButton}
              />
            </div>
          )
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
        rowActions={(row: DocumentRow) => (
          <RowActions
            items={[{ id: 'open', label: t('club_documents.panel.actions.open'), href: `${LIST_HREF}/${row.id}` }]}
          />
        )}
        onRowClick={(row: DocumentRow) => {
          router.push(`${LIST_HREF}/${row.id}`)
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
  )
}
