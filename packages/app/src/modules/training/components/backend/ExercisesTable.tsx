'use client'
// `/backend/training/exercises` — the administrator's view of every exercise of the club (exercise library spec *UI*,
// Q-EX09; REQ-EX08; #1690): name, visibility, parts, author and the last change, with a name search and the scope
// and part filters. Own exercises of coaches who left stay here: the row actions make an exercise a club exercise or
// delete it (both with the version; a 409 shows the conflict) and open the member page to edit it.
import * as React from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { DataTable, type DataTableProps } from '@open-mercato/ui/backend/DataTable'
import { EmptyState } from '@open-mercato/ui/backend/EmptyState'
import type { FilterDef, FilterValues } from '@open-mercato/ui/backend/FilterOverlay'
import { RowActions } from '@open-mercato/ui/backend/RowActions'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { useConfirmDialog } from '@open-mercato/ui/backend/confirm-dialog'
import { surfaceRecordConflict } from '@open-mercato/ui/backend/conflicts'
import { apiCall, apiCallOrThrow } from '@open-mercato/ui/backend/utils/apiCall'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { useOrganizationScopeVersion } from '@open-mercato/shared/lib/frontend/useOrganizationScope'
import { StatusTag, TableLoadError, useClubVocabularyT } from '@vereino/ui'
import { OUTLINE_PARTS, type OutlinePart } from '../../lib/outline'
import {
  deleteExercise,
  exerciseHref,
  exerciseListUrl,
  updateExercise,
  type Exercise,
  type ExercisePage,
} from '../exercise-client'

const PAGE_SIZE = 50
const QUERY_KEY = 'training-backend-exercises'

const text = (value: unknown) => (typeof value === 'string' && value ? value : undefined)

export function ExercisesTable() {
  const t = useClubVocabularyT(useT(), apiCall)
  const locale = useLocale()
  const queryClient = useQueryClient()
  const scopeVersion = useOrganizationScopeVersion()
  const { confirm, ConfirmDialogElement } = useConfirmDialog()
  const [search, setSearch] = React.useState('')
  const [filters, setFilters] = React.useState<FilterValues>({})
  const [page, setPage] = React.useState(1)
  const scope = text(filters.scope) as 'mine' | 'club' | undefined
  const part = text(filters.part) as OutlinePart | undefined
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: [QUERY_KEY, search, scope, part, page, scopeVersion],
    queryFn: async (): Promise<ExercisePage> => {
      const call = await apiCallOrThrow<ExercisePage>(
        exerciseListUrl({ q: search.trim() || undefined, scope, part, page, pageSize: PAGE_SIZE }),
      )
      return call.result ?? { items: [], total: 0, page: 1, pageSize: PAGE_SIZE, totalPages: 0 }
    },
  })

  const columns = React.useMemo<DataTableProps<Exercise>['columns']>(
    () => [
      {
        accessorKey: 'name',
        header: t('training.outline.fields.exerciseName'),
        meta: { priority: 1, truncate: true, maxWidth: '24rem' },
        cell: ({ row }) => <span className="font-medium">{row.original.name}</span>,
      },
      {
        id: 'visibility',
        header: t('training.exercises.columns.visibility'),
        meta: { priority: 2 },
        cell: ({ row }) => (
          <StatusTag status={row.original.visibility === 'club' ? 'info' : 'neutral'}>
            {t(row.original.visibility === 'club' ? 'training.exercises.badges.club' : 'training.exercises.badges.own')}
          </StatusTag>
        ),
      },
      {
        id: 'parts',
        header: t('training.exercises.fields.parts'),
        meta: { priority: 3 },
        cell: ({ row }) => row.original.parts.map((value) => t(`training.outline.parts.${value}`)).join(', '),
      },
      {
        accessorKey: 'authorName',
        header: t('training.backend.columns.author'),
        meta: { priority: 3 },
        cell: ({ row }) => row.original.authorName ?? '',
      },
      {
        accessorKey: 'updatedAt',
        header: t('training.backend.columns.updatedAt'),
        meta: { priority: 4 },
        cell: ({ row }) => (
          <span className="whitespace-nowrap">{new Date(row.original.updatedAt).toLocaleDateString(locale)}</span>
        ),
      },
    ],
    [t, locale],
  )
  const filterDefs = React.useMemo<FilterDef[]>(
    () => [
      {
        id: 'scope',
        label: t('training.exercises.filters.scope'),
        type: 'select',
        options: [
          { value: 'mine', label: t('training.exercises.scopes.mine') },
          { value: 'club', label: t('training.exercises.scopes.club') },
        ],
      },
      {
        id: 'part',
        label: t('training.library.part'),
        type: 'select',
        options: OUTLINE_PARTS.map((value) => ({ value, label: t(`training.outline.parts.${value}`) })),
      },
    ],
    [t],
  )

  const refresh = () => queryClient.invalidateQueries({ queryKey: [QUERY_KEY] })
  const write = async (action: () => Promise<unknown>, success: string, failure: string) => {
    try {
      await action()
      flash(success, 'success')
    } catch (err: unknown) {
      if (!surfaceRecordConflict(err, t)) flash(err instanceof Error && err.message ? err.message : failure, 'error')
    }
    await refresh()
  }
  const remove = async (row: Exercise) => {
    const confirmed = await confirm({
      title: t('training.exercises.confirmDelete'),
      text: t('training.exercises.confirmDeleteText'),
      confirmText: t('training.editor.delete'),
      cancelText: t('training.editor.cancel'),
      variant: 'destructive',
    })
    if (!confirmed) return
    await write(
      () => deleteExercise(row.id, row.updatedAt, t('training.exercises.errors.delete')),
      t('training.exercises.deleted'),
      t('training.exercises.errors.delete'),
    )
  }

  return (
    <div className="flex flex-col gap-4" data-testid="training-backend-exercises">
      <p className="text-muted-foreground text-sm">{t('training.exercises.backendDescription')}</p>
      <DataTable<Exercise>
        title={t('training.exercises.title')}
        titleHeadingLevel={1}
        entityId="training:exercise"
        extensionTableId="training.exercises"
        columns={columns}
        data={data?.items ?? []}
        isLoading={isLoading}
        error={
          error ? (
            <TableLoadError
              message={t('training.exercises.errors.load')}
              retryLabel={t('training.club.actions.retry')}
              onRetry={() => void refetch()}
            />
          ) : null
        }
        emptyState={
          <div data-testid="training-backend-exercises-empty">
            <EmptyState title={t('training.exercises.title')} description={t('training.exercises.empty')} />
          </div>
        }
        searchValue={search}
        searchPlaceholder={t('training.exercises.sheet.search')}
        onSearchChange={(value: string) => {
          setSearch(value)
          setPage(1)
        }}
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
        rowActions={(row: Exercise) => (
          <RowActions
            items={[
              { id: 'open', label: t('training.exercises.actions.open'), href: exerciseHref(row.id) },
              ...(row.visibility === 'own'
                ? [
                    {
                      id: 'make-club',
                      label: t('training.exercises.actions.makeClub'),
                      onSelect: () => {
                        void write(
                          () =>
                            updateExercise(
                              row.id,
                              { visibility: 'club' },
                              row.updatedAt,
                              t('training.exercises.errors.save'),
                            ),
                          t('training.exercises.updated'),
                          t('training.exercises.errors.save'),
                        )
                      },
                    },
                  ]
                : []),
              {
                id: 'delete',
                label: t('training.editor.delete'),
                destructive: true,
                onSelect: () => {
                  void remove(row)
                },
              },
            ]}
          />
        )}
        pagination={{
          page,
          pageSize: PAGE_SIZE,
          total: data?.total ?? 0,
          totalPages: data?.totalPages ?? 0,
          onPageChange: setPage,
        }}
      />
      {ConfirmDialogElement}
    </div>
  )
}
