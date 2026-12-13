'use client'
// The levels of a discipline on the age category page (any-discipline spec REQ-AD05, REQ-AD06, *UI* row of
// `/backend/groups/age-categories`; #1502): under the categories of a discipline whose template has levels, the club's
// levels of that discipline in the dictionary's order (`GET /api/groups/options/levels?discipline=`). The club
// administrator (`dictionaries.manage`) renames, adds, reorders and removes them on the platform dictionaries page,
// like any dictionary; everyone else reads the list.
import * as React from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { DataTable } from '@open-mercato/ui/backend/DataTable'
import { readApiResultOrThrow } from '@open-mercato/ui/backend/utils/apiCall'
import { Button } from '@open-mercato/ui/primitives/button'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { useOrganizationScopeVersion } from '@open-mercato/shared/lib/frontend/useOrganizationScope'
import { TableLoadError } from '@vereino/ui'
import { DICTIONARIES_HREF, type TableColumns } from './client-helpers'
import type { SectionLevels } from './section-levels'

type LevelRow = SectionLevels['items'][number]

function fetchDisciplineLevels(discipline: string): Promise<SectionLevels> {
  return readApiResultOrThrow<SectionLevels>(`/api/groups/options/levels?discipline=${encodeURIComponent(discipline)}`)
}

export function DisciplineLevelsTable({ discipline, canEdit }: { discipline: string; canEdit: boolean }) {
  const t = useT()
  const scopeVersion = useOrganizationScopeVersion()
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['groups-discipline-levels', discipline, scopeVersion],
    queryFn: () => fetchDisciplineLevels(discipline),
  })
  const columns = React.useMemo<TableColumns<LevelRow>>(
    () => [{ accessorKey: 'label', header: t('groups.levels.columns.name'), enableSorting: false }],
    [t],
  )
  return (
    <div className="mt-8" data-testid={`discipline-levels-${discipline}`}>
      <DataTable<LevelRow>
        title={t('groups.levels.title')}
        titleHeadingLevel={2}
        entityId="groups:level"
        extensionTableId="groups.levels"
        actions={
          canEdit ? (
            <Button asChild variant="outline">
              <Link href={DICTIONARIES_HREF} data-testid="levels-dictionary-link">
                {t('groups.levels.actions.dictionary')}
              </Link>
            </Button>
          ) : null
        }
        columns={columns}
        data={data?.items ?? []}
        isLoading={isLoading}
        error={
          error ? (
            <TableLoadError
              message={t('groups.levels.errors.load')}
              retryLabel={t('groups.common.retry')}
              onRetry={() => void refetch()}
            />
          ) : null
        }
        emptyState={
          <p className="text-muted-foreground text-sm">
            {canEdit ? t('groups.levels.emptyAdmin') : t('groups.levels.empty')}
          </p>
        }
      />
    </div>
  )
}
