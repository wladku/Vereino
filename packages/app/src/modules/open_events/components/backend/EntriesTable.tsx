'use client'
// `/backend/open_events/entries` (open tournaments spec B-OE1, REQ-OE07, BR-OE5; #1112): the confirmed entries of
// every club event the caller organises in a `DataTable` — entry (a team's name or a child's name), club or birth year,
// event, category, state, claimed tier, confirmed date and the waiting number — with the event, category (once an event
// is chosen), state and tier filters and the name search, all query parameters of `GET /api/open_events/entries`. A row opens the entry; the entry's name is also a link, because the platform row click is not
// reachable by keyboard (WCAG 2.1.1, #1034). An empty list is a sentence, not an empty table (lesson
// `empty-datatable-axe-at-375`).
import * as React from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { DataTable, type DataTableProps } from '@open-mercato/ui/backend/DataTable'
import { ErrorMessage, LoadingMessage } from '@open-mercato/ui/backend/detail'
import { Button } from '@open-mercato/ui/primitives/button'
import { Input } from '@open-mercato/ui/primitives/input'
import { Label } from '@open-mercato/ui/primitives/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@open-mercato/ui/primitives/select'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { useOrganizationScopeVersion } from '@open-mercato/shared/lib/frontend/useOrganizationScope'
import { TableLoadError, browserTimeZone, useClubTimeZone } from '@vereino/ui'
import { FEE_TIERS } from '../../lib/fees'
import { ENTRY_STATES } from '../../lib/states'
import { EntryStateTag, tierLabel, useDebounced } from '../club/EntryParts'
import {
  instantDateLabel,
  useEntries,
  type EntryListItem,
  type EntryState,
  type FeeTier,
  type Translate,
} from '../club/entries-client'
import { useOpenEvents } from '../club/open-events-client'

const PAGE_SIZE = 50
/** A Radix select item cannot have an empty value. */
const ALL = 'all'
const STATES = ENTRY_STATES.filter((state): state is Exclude<EntryState, 'unconfirmed'> => state !== 'unconfirmed')

export function backendEntryHref(id: string): string {
  return `/backend/open_events/entries/${encodeURIComponent(id)}`
}

function buildColumns(t: Translate, locale: string, timeZone: string): DataTableProps<EntryListItem>['columns'] {
  return [
    {
      id: 'entry',
      header: t('open_events.backend.columns.entry'),
      enableSorting: false,
      meta: { priority: 1 },
      cell: ({ row }) => (
        <span className="flex flex-col">
          <Link
            className="font-medium underline-offset-4 hover:underline"
            href={backendEntryHref(row.original.id)}
            data-testid="open-entries-row"
            data-entry-id={row.original.id}
            data-state={row.original.state}
            {...(row.original.state === 'waiting' && row.original.waitingNumber !== null
              ? { 'data-waiting-number': String(row.original.waitingNumber) }
              : {})}
          >
            {row.original.title}
          </Link>
          {row.original.subtitle ? (
            <span className="text-muted-foreground text-xs">{row.original.subtitle}</span>
          ) : null}
        </span>
      ),
    },
    {
      id: 'event',
      header: t('open_events.backend.columns.event'),
      enableSorting: false,
      meta: { priority: 2 },
      cell: ({ row }) => row.original.eventName,
    },
    {
      id: 'category',
      header: t('open_events.backend.columns.category'),
      enableSorting: false,
      meta: { priority: 2 },
      cell: ({ row }) => row.original.categoryName,
    },
    {
      id: 'state',
      header: t('open_events.backend.columns.state'),
      enableSorting: false,
      meta: { priority: 1 },
      cell: ({ row }) => (
        <span className="flex flex-wrap items-center gap-2">
          <EntryStateTag state={row.original.state} />
          {row.original.state === 'waiting' && row.original.waitingNumber !== null ? (
            <span className="tabular-nums">
              {t('open_events.entries.list.waitingNumber', { number: row.original.waitingNumber })}
            </span>
          ) : null}
        </span>
      ),
    },
    {
      id: 'tier',
      header: t('open_events.backend.columns.tier'),
      enableSorting: false,
      meta: { priority: 3 },
      cell: ({ row }) => tierLabel(t, row.original.feeTierClaim),
    },
    {
      id: 'confirmed',
      header: t('open_events.backend.columns.confirmed'),
      enableSorting: false,
      meta: { priority: 3 },
      cell: ({ row }) => instantDateLabel(row.original.confirmedAt, locale, timeZone),
    },
  ]
}

function FilterSelect({
  id,
  label,
  value,
  onChange,
  allLabel,
  options,
  testId,
}: {
  id: string
  label: string
  value: string | null
  onChange: (value: string | null) => void
  allLabel: string
  options: readonly { value: string; label: string }[]
  testId: string
}) {
  return (
    <div className="flex flex-col gap-1">
      <Label htmlFor={id}>{label}</Label>
      <Select
        value={value ?? ALL}
        onValueChange={(next) => {
          onChange(next === ALL ? null : next)
        }}
      >
        <SelectTrigger id={id} className="min-h-11" data-testid={testId}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>{allLabel}</SelectItem>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

export function EntriesTable() {
  const t = useT()
  const locale = useLocale()
  const router = useRouter()
  const scopeVersion = useOrganizationScopeVersion()
  const timeZone = useClubTimeZone() ?? browserTimeZone()
  const id = React.useId()
  const [clubEventId, setClubEventId] = React.useState<string | null>(null)
  const [categoryId, setCategoryId] = React.useState<string | null>(null)
  const [state, setState] = React.useState<EntryState | null>(null)
  const [tier, setTier] = React.useState<FeeTier | null>(null)
  const [search, setSearch] = React.useState('')
  const [page, setPage] = React.useState(1)
  const q = useDebounced(search.trim())
  const query = useEntries({ clubEventId, categoryId, state, feeTierClaim: tier, q, page, pageSize: PAGE_SIZE }, [
    scopeVersion,
  ])
  const events = useOpenEvents()
  const columns = React.useMemo(() => buildColumns(t, locale, timeZone), [t, locale, timeZone])

  const load = query.data
  const list = load?.status === 'ok' ? load.list : null
  const items = list?.items ?? []
  const eventOptions = (events.data?.items ?? [])
    .filter((item) => item.openEvent !== null)
    .map((item) => ({ value: item.clubEventId, label: item.name }))
  const categoryOptions = (list?.categories ?? []).map((category) => ({ value: category.id, label: category.name }))
  const filtered = Boolean(clubEventId || categoryId || state || tier || q)

  const controls = (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="open-entries-filters">
      <div className="flex flex-col gap-1">
        <Label htmlFor={`${id}-search`}>{t('open_events.entries.list.search')}</Label>
        <Input
          id={`${id}-search`}
          type="search"
          className="min-h-11"
          value={search}
          maxLength={100}
          onChange={(event) => {
            setSearch(event.target.value)
            setPage(1)
          }}
          data-testid="open-entries-search"
        />
      </div>
      <FilterSelect
        id={`${id}-event`}
        label={t('open_events.backend.filters.event')}
        value={clubEventId}
        onChange={(next) => {
          setClubEventId(next)
          setCategoryId(null)
          setPage(1)
        }}
        allLabel={t('open_events.backend.filters.allEvents')}
        options={eventOptions}
        testId="open-entries-event-filter"
      />
      {clubEventId && categoryOptions.length > 0 ? (
        <FilterSelect
          id={`${id}-category`}
          label={t('open_events.backend.filters.category')}
          value={categoryId}
          onChange={(next) => {
            setCategoryId(next)
            setPage(1)
          }}
          allLabel={t('open_events.entries.list.allCategories')}
          options={categoryOptions}
          testId="open-entries-category-filter"
        />
      ) : null}
      <FilterSelect
        id={`${id}-state`}
        label={t('open_events.backend.filters.state')}
        value={state}
        onChange={(next) => {
          setState(STATES.find((value) => value === next) ?? null)
          setPage(1)
        }}
        allLabel={t('open_events.backend.filters.allStates')}
        options={STATES.map((value) => ({ value, label: t(`open_events.entries.states.${value}`) }))}
        testId="open-entries-state-filter"
      />
      <FilterSelect
        id={`${id}-tier`}
        label={t('open_events.backend.filters.tier')}
        value={tier}
        onChange={(next) => {
          setTier(FEE_TIERS.find((value) => value === next) ?? null)
        }}
        allLabel={t('open_events.backend.filters.allTiers')}
        options={FEE_TIERS.map((value) => ({ value, label: tierLabel(t, value) }))}
        testId="open-entries-tier-filter"
      />
    </div>
  )

  let body: React.ReactNode
  if (load === null) {
    body = (
      <p className="text-muted-foreground" data-testid="open-entries-forbidden">
        {t('open_events.entries.noAccess')}
      </p>
    )
  } else if (load?.status === 'not_found') {
    body = (
      <p className="text-muted-foreground" data-testid="open-entries-not-found">
        {t('open_events.errors.open_event_not_found')}
      </p>
    )
  } else if (!list && query.isFetching) {
    body = <LoadingMessage label={t('open_events.club.loading')} />
  } else if (!list) {
    body = (
      <ErrorMessage
        label={t('open_events.entries.errors.list')}
        action={
          <Button type="button" variant="outline" className="min-h-11" onClick={() => void query.refetch()}>
            {t('open_events.club.actions.retry')}
          </Button>
        }
      />
    )
  } else if (items.length === 0) {
    body = (
      <p className="text-muted-foreground" data-testid="open-entries-empty">
        {t(filtered ? 'open_events.entries.list.emptyFiltered' : 'open_events.backend.empty')}
      </p>
    )
  } else {
    body = (
      <div className="relative max-w-full min-w-0 overflow-x-auto">
        <DataTable<EntryListItem>
          extensionTableId="open_events.entries"
          columns={columns}
          data={items}
          isLoading={query.isFetching}
          error={
            query.error ? (
              <TableLoadError
                message={t('open_events.entries.errors.list')}
                retryLabel={t('open_events.club.actions.retry')}
                onRetry={() => void query.refetch()}
              />
            ) : null
          }
          onRowClick={(row: EntryListItem) => {
            router.push(backendEntryHref(row.id))
          }}
          pagination={{
            page,
            pageSize: PAGE_SIZE,
            total: list.total,
            totalPages: list.totalPages,
            onPageChange: setPage,
          }}
        />
      </div>
    )
  }

  return (
    <section
      className="flex flex-col gap-4"
      data-testid="open-entries-list"
      aria-labelledby="open-entries-backend-title"
      aria-busy={query.isFetching}
    >
      <div className="flex flex-col gap-1">
        <h1 id="open-entries-backend-title" className="text-2xl font-semibold">
          {t('open_events.backend.title')}
        </h1>
        <p className="text-muted-foreground text-sm">{t('open_events.backend.description')}</p>
      </div>
      {controls}
      {body}
    </section>
  )
}
