'use client'
// `/backend/people/persons` (club spec UI table; UX parity spec REQ-U01, B-09): the people in the caller's record
// scope — the club administrator and a coordinator see the whole club (a coordinator the basic data only). The
// perspectives All / Staff / Children / Without account are an app-owned tablist above the table (DD-U03); the
// filters section, group, role, account and age, the first- or last-name search and the page live in the URL, so a
// reload restores the view and the back button steps through it. Columns: name, age, roles, groups (from the `groups`
// enricher), account and guardians. The add action for `people.manage`; since #262 (navigation spec REQ-N12) the role
// filter includes the facility attendant and an "Import" button opens the imports page.
import * as React from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { DataTable } from '@open-mercato/ui/backend/DataTable'
import type { FilterDef, FilterValues } from '@open-mercato/ui/backend/FilterOverlay'
import { RowActions } from '@open-mercato/ui/backend/RowActions'
import { fetchCrudList } from '@open-mercato/ui/backend/utils/crud'
import { Button } from '@open-mercato/ui/primitives/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@open-mercato/ui/primitives/tabs'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { useOrganizationScopeVersion } from '@open-mercato/shared/lib/frontend/useOrganizationScope'
import { StatusTag, TableLoadError, useClubVocabularyT } from '@vereino/ui'
import {
  PERSON_ATTENTION_FILTERS,
  PERSON_FILTER_ROLES,
  PERSON_LIST_FILTER_KEYS,
  PERSON_LIST_VIEWS,
  canRemoveLastFilter,
  isPersonListFiltered,
  listDisplayName,
  personListApiParams,
  personListUrlParams,
  personRoleBadges,
  readPersonListUrl,
  withoutLastFilter,
  type PersonListUrlState,
  type PersonListView,
} from '../lib/person-list-filters'
import { PERSONS_HREF, type PersonListItemRow, type TableColumns, type Translate } from './client-helpers'

import { useGrantedFeatures } from './useGrantedFeatures'

/** The imports page (`people.manage` + `people.pesel.view`); the "Import" button of B-09 opens it (#262). */
const IMPORTS_HREF = '/backend/people/imports'

const PAGE_SIZE = 50

type NamedRow = { id: string; name?: string | null }
type Option = { value: string; label: string }

/** Section and group options; the groups list answers only when the `groups` module is enabled. */
async function namedOptions(path: string): Promise<Option[]> {
  const data = await fetchCrudList<NamedRow>(path, { pageSize: 100, sortField: 'name', sortDir: 'asc' })
  return data.items.map((item) => ({ value: item.id, label: item.name ?? item.id }))
}

function buildColumns(t: Translate): TableColumns<PersonListItemRow> {
  const dash = <span className="text-muted-foreground">{t('people.common.empty')}</span>
  return [
    {
      id: 'name',
      header: t('people.persons.columns.name'),
      enableSorting: false,
      meta: { priority: 1 },
      cell: ({ row }) => (
        <Link className="font-medium underline-offset-4 hover:underline" href={`${PERSONS_HREF}/${row.original.id}`}>
          {listDisplayName(row.original) || t('people.common.empty')}
        </Link>
      ),
    },
    {
      id: 'age',
      header: () => <span className="block text-right">{t('people.persons.columns.age')}</span>,
      enableSorting: false,
      meta: { priority: 2 },
      cell: ({ row }) => (
        <span className="block text-right tabular-nums">
          {typeof row.original.age === 'number' ? row.original.age : dash}
        </span>
      ),
    },
    {
      id: 'roles',
      header: t('people.persons.columns.roles'),
      enableSorting: false,
      meta: { priority: 2 },
      cell: ({ row }) => {
        const badges = personRoleBadges({
          roles: row.original.roles ?? [],
          hasWards: row.original.hasWards === true,
          membershipRoles: (row.original._groups?.groups ?? []).map((group) => group.role),
        })
        if (badges.length === 0) return dash
        return (
          <span className="flex flex-wrap gap-1">
            {badges.map((badge) => (
              <StatusTag key={badge} status="info">
                {t(`people.persons.roleBadges.${badge}`)}
              </StatusTag>
            ))}
          </span>
        )
      },
    },
    {
      id: 'groups',
      header: t('people.persons.columns.groups'),
      enableSorting: false,
      meta: { priority: 3 },
      cell: ({ row }) => {
        const groups = row.original._groups?.groups ?? []
        if (groups.length === 0) return dash
        return groups
          .map((group) =>
            group.role === 'participant'
              ? group.name
              : t('people.persons.groupWithRole', {
                  name: group.name,
                  role: t(`people.persons.membershipRoles.${group.role}`),
                }),
          )
          .join(', ')
      },
    },
    {
      accessorKey: 'hasAccount',
      header: t('people.persons.columns.account'),
      enableSorting: false,
      meta: { priority: 3 },
      cell: ({ row }) => (
        <StatusTag status={row.original.hasAccount ? 'success' : 'neutral'}>
          {row.original.hasAccount ? t('people.persons.account.yes') : t('people.persons.account.no')}
        </StatusTag>
      ),
    },
    {
      id: 'guardians',
      header: t('people.persons.columns.guardians'),
      enableSorting: false,
      meta: { priority: 4 },
      cell: ({ row }) => {
        const guardians = row.original.guardians ?? []
        if (guardians.length === 0) return dash
        return (
          <span className="flex flex-wrap gap-x-2">
            {guardians.map((guardian) => (
              <Link
                key={guardian.id}
                className="underline-offset-4 hover:underline"
                href={`${PERSONS_HREF}/${guardian.id}`}
                onClick={(event) => {
                  event.stopPropagation()
                }}
              >
                {guardian.displayName}
              </Link>
            ))}
          </span>
        )
      },
    },
  ]
}

/** The state of the overlay's fields from the URL state, and back. */
function filterValuesOf(state: PersonListUrlState): FilterValues {
  return { ...state.filters }
}

function filtersFrom(values: FilterValues): PersonListUrlState['filters'] {
  const filters: PersonListUrlState['filters'] = {}
  for (const key of PERSON_LIST_FILTER_KEYS) {
    const value: unknown = values[key]
    if (typeof value === 'string' && value.trim()) filters[key] = value.trim()
  }
  return filters
}

export function PersonsTable() {
  const t = useClubVocabularyT(useT(), apiCall)
  const features = useGrantedFeatures()
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const scopeVersion = useOrganizationScopeVersion()
  const state = React.useMemo(() => readPersonListUrl((key) => searchParams.get(key)), [searchParams])
  // The search box is local while typing; the URL follows it without adding history entries. A search changed from
  // outside (back button, "Clear filters") is adopted during render.
  const [search, setSearch] = React.useState(state.search)
  const [urlSearch, setUrlSearch] = React.useState(state.search)
  if (urlSearch !== state.search) {
    setUrlSearch(state.search)
    setSearch(state.search)
  }

  const navigate = React.useCallback(
    (next: PersonListUrlState, mode: 'push' | 'replace') => {
      const query = new URLSearchParams(personListUrlParams(next)).toString()
      const href = query ? `${pathname}?${query}` : pathname
      if (mode === 'push') router.push(href, { scroll: false })
      else router.replace(href, { scroll: false })
    },
    [pathname, router],
  )

  const apiParams = personListApiParams(state)
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['people-persons', apiParams, state.page, scopeVersion],
    queryFn: () =>
      fetchCrudList<PersonListItemRow>('people/persons', {
        page: state.page,
        pageSize: PAGE_SIZE,
        sortField: 'createdAt',
        sortDir: 'desc',
        ...apiParams,
      }),
  })

  // The section and group filters need the `groups` module: without it the groups list fails and they are not offered.
  const groupsQuery = useQuery({
    queryKey: ['people-persons-group-options', scopeVersion],
    queryFn: () => namedOptions('groups/groups'),
    retry: false,
  })
  const groupsAvailable = groupsQuery.isSuccess

  const columns = React.useMemo(() => buildColumns(t), [t])
  const filterDefs = React.useMemo<FilterDef[]>(() => {
    const roles = PERSON_FILTER_ROLES.filter((role) => groupsAvailable || role !== 'participant')
    const defs: FilterDef[] = []
    if (groupsAvailable) {
      defs.push(
        {
          id: 'sectionId',
          label: t('people.persons.filters.section'),
          type: 'select',
          loadOptions: async () => {
            try {
              return await namedOptions('club_core/sections')
            } catch {
              return []
            }
          },
        },
        {
          id: 'groupId',
          label: t('people.persons.filters.group'),
          type: 'select',
          options: groupsQuery.data,
        },
      )
    }
    defs.push(
      {
        id: 'role',
        label: t('people.persons.filters.role'),
        type: 'select',
        options: roles.map((role) => ({ value: role, label: t(`people.persons.filterRoles.${role}`) })),
      },
      {
        id: 'hasAccount',
        label: t('people.persons.filters.account'),
        type: 'select',
        options: [
          { value: 'true', label: t('people.persons.account.yes') },
          { value: 'false', label: t('people.persons.account.no') },
        ],
      },
      { id: 'ageFrom', label: t('people.persons.filters.ageFrom'), type: 'text', placeholder: '0' },
      { id: 'ageTo', label: t('people.persons.filters.ageTo'), type: 'text', placeholder: '120' },
    )
    // "Needs attention" (people life-cycle spec B-09, #309, #310): the club administrator's list; "missing consents"
    // reads the participants from `groups`, the account-age, 18th-birthday and contact values do not.
    if (features['people.manage']) {
      defs.push({
        id: 'attention',
        label: t('people.persons.filters.attention'),
        type: 'select',
        options: PERSON_ATTENTION_FILTERS.filter((value) => groupsAvailable || value !== 'missing_consents').map(
          (value) => ({ value, label: t(`people.persons.filters.attention.${value}`) }),
        ),
      })
    }
    return defs
  }, [t, groupsAvailable, groupsQuery.data, features])

  const filtered = isPersonListFiltered(state)
  const canManage = features['people.manage']
  const clearAll = () => {
    navigate({ view: 'all', search: '', page: 1, filters: {} }, 'push')
  }

  // A narrowed list that matches nobody gets the platform's filter-aware empty state ("Clear all filters", "Remove
  // last filter"); the plain empty list offers "Add person".
  const filterAwareEmptyState = {
    active: filtered,
    entityNamePlural: t('people.persons.entityPlural'),
    canRemoveLast: canRemoveLastFilter(state),
    onClearAll: clearAll,
    onRemoveLast: () => {
      navigate(withoutLastFilter(state), 'push')
    },
  }
  const emptyState = (
    <div className="flex flex-col items-start gap-2">
      <p className="text-muted-foreground text-sm">{t('people.persons.emptyFirst')}</p>
      {canManage ? (
        <Button asChild size="sm">
          <Link href={`${PERSONS_HREF}/create`}>{t('people.persons.actions.create')}</Link>
        </Button>
      ) : null}
    </div>
  )

  return (
    <div className="flex flex-col gap-3">
      {/* The DataTable `toolbar` prop would replace its search and filter bar, so the tablist sits above the table. */}
      <Tabs
        value={state.view}
        onValueChange={(value: string) => {
          navigate({ ...state, view: value as PersonListView, page: 1 }, 'push')
        }}
      >
        <TabsList aria-label={t('people.persons.views.label')} className="max-w-full overflow-x-auto">
          {PERSON_LIST_VIEWS.map((view) => (
            <TabsTrigger key={view} value={view}>
              {t(`people.persons.views.${view}`)}
            </TabsTrigger>
          ))}
        </TabsList>
        {/* The selected tab controls this panel (its `aria-controls`); the table shows the selected view. */}
        <TabsContent value={state.view}>
          <DataTable<PersonListItemRow>
            title={t('people.persons.title')}
            titleHeadingLevel={1}
            entityId="people:person"
            extensionTableId="people.persons"
            // The Polish page info with the query time does not fit at 320 px on CI fonts (lesson
            // `datatable-query-time-overflows-320-px`; TEST-SV07, #1682).
            showQueryTime={false}
            actions={
              canManage ? (
                <div className="flex flex-wrap gap-2">
                  {/* The imports page needs both features (its page meta); since #262 this is its entry point. */}
                  {features['people.pesel.view'] ? (
                    <Button asChild variant="outline">
                      <Link href={IMPORTS_HREF}>{t('people.persons.actions.import')}</Link>
                    </Button>
                  ) : null}
                  <Button asChild>
                    <Link href={`${PERSONS_HREF}/create`}>{t('people.persons.actions.create')}</Link>
                  </Button>
                </div>
              ) : null
            }
            columns={columns}
            data={data?.items ?? []}
            isLoading={isLoading}
            error={
              error ? (
                <TableLoadError
                  message={t('people.persons.errors.load')}
                  retryLabel={t('people.common.retry')}
                  onRetry={() => void refetch()}
                />
              ) : null
            }
            emptyState={emptyState}
            filterAwareEmptyState={filterAwareEmptyState}
            searchValue={search}
            searchPlaceholder={t('people.persons.search')}
            onSearchChange={(value: string) => {
              setSearch(value)
              navigate({ ...state, search: value, page: 1 }, 'replace')
            }}
            filters={filterDefs}
            filterValues={filterValuesOf(state)}
            onFiltersApply={(values: FilterValues) => {
              navigate({ ...state, filters: filtersFrom(values), page: 1 }, 'push')
            }}
            onFiltersClear={() => {
              navigate({ ...state, filters: {}, page: 1 }, 'push')
            }}
            rowActions={(row: PersonListItemRow) => (
              <RowActions items={[{ id: 'open', label: t('people.common.open'), href: `${PERSONS_HREF}/${row.id}` }]} />
            )}
            onRowClick={(row: PersonListItemRow) => {
              router.push(`${PERSONS_HREF}/${row.id}`)
            }}
            pagination={{
              page: state.page,
              pageSize: PAGE_SIZE,
              total: data?.total ?? 0,
              totalPages: data?.totalPages ?? 0,
              onPageChange: (page: number) => {
                navigate({ ...state, page }, 'push')
              },
            }}
          />
        </TabsContent>
      </Tabs>
    </div>
  )
}
