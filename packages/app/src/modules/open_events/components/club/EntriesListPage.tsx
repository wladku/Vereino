'use client'
// `/club/open-events/[clubEventId]/entries` — the entries of one club event the caller organises, on the phone (open
// tournaments spec M-OE3, REQ-OE07, REQ-OE08, REQ-OE09, BR-OE5; #1112): the category filter chips (each with its
// accepted entries "x / places"), the tabs New, Waiting list (numbered), Accepted and Closed (`?tab=`), the name search
// and one card per entry — a team's name and club or a child's name and birth year, the claimed fee tier and the
// confirmed date (the closing state and date on Closed). "Add entry" opens the hand-made entry (REQ-OE09). States:
// loading skeleton, error with retry, not found (an event the caller does not organise), no access, an empty sentence
// per tab. Phase 3 (#1113, DD-OE09): an accepted or closed entry's card shows its fee and fee state, and "Paid fees of
// cancelled entries" lists the closed entries whose fee was paid (a refund is the treasurer's, by the club's rule).
// Phase 4 (#1114): links to the start list (print page and CSV), the check-in and the final standings.
import * as React from 'react'
import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useQueryClient } from '@tanstack/react-query'
import { ErrorMessage } from '@open-mercato/ui/backend/detail'
import { Alert, AlertDescription } from '@open-mercato/ui/primitives/alert'
import { Button } from '@open-mercato/ui/primitives/button'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { MemberSkeleton, browserTimeZone, useClubTimeZone } from '@vereino/ui'
import { clubCheckInHref, clubEntryHref, clubStandingsHref, clubStartListPrintHref } from '../../lib/paths'
import { AddEntrySheet, type AddEntryCategory } from './AddEntrySheet'
import { EntryStateTag, EntryTabs, FIELD_CLASS, FeeStateTag, tierLabel, useDebounced } from './EntryParts'
import { OpenEventsClubFrame } from './OpenEventsClubFrame'
import {
  ENTRIES_QUERY_KEY,
  ENTRIES_SUMMARY_QUERY_KEY,
  categoryIsFull,
  instantDateLabel,
  placesLabel,
  tabFromParam,
  useEntries,
  type EntryCategorySummary,
  type EntryListItem,
  type EntryTab,
} from './entries-client'
import { CLUB_OPEN_EVENTS_HREF, moneyLabel, openEventSetupHref, useOpenEvent } from './open-events-client'

function EntryCard({ item }: { item: EntryListItem }) {
  const t = useT()
  const locale = useLocale()
  const timeZone = useClubTimeZone() ?? browserTimeZone()
  const closed = item.tab === 'closed'
  const date = instantDateLabel(closed ? item.closedAt : item.confirmedAt, locale, timeZone)
  return (
    <li>
      <Link
        href={clubEntryHref(item.id)}
        className="bg-card hover:bg-muted focus-visible:ring-ring flex min-h-11 flex-col gap-1 rounded-lg border p-4 focus-visible:ring-2 focus-visible:outline-none"
        data-testid="open-entries-row"
        data-entry-id={item.id}
        data-state={item.state}
        {...(item.state === 'waiting' && item.waitingNumber !== null
          ? { 'data-waiting-number': String(item.waitingNumber) }
          : {})}
      >
        <span className="flex flex-wrap items-baseline gap-2">
          {item.state === 'waiting' && item.waitingNumber !== null ? (
            <span className="font-semibold tabular-nums">
              {t('open_events.entries.list.waitingNumber', { number: item.waitingNumber })}
            </span>
          ) : null}
          <span className="font-semibold break-words">{item.title}</span>
          {item.subtitle ? <span className="text-muted-foreground break-words">{item.subtitle}</span> : null}
        </span>
        <span className="text-muted-foreground text-sm">
          {[
            item.categoryName,
            tierLabel(t, item.feeTierClaim),
            item.source === 'organiser' ? t('open_events.entries.list.byHand') : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
        {closed ? (
          <span className="flex flex-wrap items-center gap-2 text-sm">
            <EntryStateTag state={item.state} />
            {date ? (
              <span className="text-muted-foreground">{t('open_events.entries.list.closedOn', { date })}</span>
            ) : null}
          </span>
        ) : date ? (
          <span className="text-muted-foreground text-sm">{t('open_events.entries.list.confirmedOn', { date })}</span>
        ) : null}
        {item.feeState !== 'none' && item.feeAmount ? (
          <span className="flex flex-wrap items-center gap-2 text-sm" data-testid="open-entries-fee">
            <span className="tabular-nums">{moneyLabel(item.feeAmount, item.currency, locale)}</span>
            <FeeStateTag state={item.feeState} />
          </span>
        ) : null}
      </Link>
    </li>
  )
}

/** DD-OE09: the closed entries of the event whose fee was paid; nothing while there are none. */
function PaidAfterClose({ clubEventId }: { clubEventId: string }) {
  const t = useT()
  const query = useEntries({ clubEventId, tab: 'closed', feeState: 'paid' })
  const list = query.data?.status === 'ok' ? query.data.list : null
  if (!list || list.items.length === 0) return null
  return (
    <section
      aria-labelledby="open-entries-paid-after-close-heading"
      className="flex flex-col gap-2"
      data-testid="open-entries-paid-after-close"
    >
      <h2 id="open-entries-paid-after-close-heading" className="text-lg font-semibold">
        {t('open_events.entries.list.paidAfterClose')}
      </h2>
      <Alert style="light" status="warning">
        <AlertDescription>{t('open_events.entries.list.paidAfterCloseHelp')}</AlertDescription>
      </Alert>
      <ul className="flex flex-col gap-3">
        {list.items.map((item) => (
          <EntryCard key={item.id} item={item} />
        ))}
      </ul>
    </section>
  )
}

function CategoryChips({
  categories,
  categoryId,
  onChange,
}: {
  categories: readonly EntryCategorySummary[]
  categoryId: string | null
  onChange: (categoryId: string | null) => void
}) {
  const t = useT()
  if (categories.length === 0) return null
  const chipClass = (selected: boolean) =>
    `focus-visible:ring-ring inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm focus-visible:ring-2 focus-visible:outline-none ${
      selected ? 'bg-primary text-primary-foreground border-primary' : 'bg-background hover:bg-muted'
    }`
  return (
    <div role="group" aria-label={t('open_events.entries.list.categories')} className="flex flex-wrap gap-2">
      <button
        type="button"
        className={chipClass(categoryId === null)}
        aria-pressed={categoryId === null}
        data-testid="open-entries-category-all"
        onClick={() => {
          onChange(null)
        }}
      >
        {t('open_events.entries.list.allCategories')}
      </button>
      {categories.map((category) => {
        const selected = categoryId === category.id
        const full = categoryIsFull(category)
        return (
          <button
            key={category.id}
            type="button"
            className={chipClass(selected)}
            aria-pressed={selected}
            data-testid="open-entries-category-chip"
            data-category-id={category.id}
            data-full={full ? 'true' : 'false'}
            onClick={() => {
              onChange(selected ? null : category.id)
            }}
          >
            <span className="break-words">{category.name}</span>
            <span
              className="tabular-nums"
              aria-hidden="true"
              data-testid="open-entries-places"
              data-category-id={category.id}
            >
              {placesLabel(category)}
            </span>
            <span className="sr-only">
              {category.places === null
                ? t('open_events.entries.list.placesUnlimited', { taken: category.taken })
                : t('open_events.entries.list.placesOf', { taken: category.taken, places: category.places })}
            </span>
          </button>
        )
      })}
    </div>
  )
}

function Entries({ clubEventId }: { clubEventId: string }) {
  const t = useT()
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const queryClient = useQueryClient()
  const tab = tabFromParam(searchParams.get('tab'))
  const [categoryId, setCategoryId] = React.useState<string | null>(null)
  const [search, setSearch] = React.useState('')
  const [adding, setAdding] = React.useState(false)
  const [added, setAdded] = React.useState<string | null>(null)
  const q = useDebounced(search)
  const query = useEntries({ clubEventId, categoryId, tab, q })
  const event = useOpenEvent(clubEventId)
  const headingId = 'open-entries-heading'
  const panelId = 'open-entries-panel'

  const setTab = (next: EntryTab) => {
    const params = new URLSearchParams(searchParams.toString())
    params.set('tab', next)
    router.replace(`${pathname}?${params.toString()}`)
  }

  const load = query.data
  const list = load?.status === 'ok' ? load.list : null
  const detail = event.data?.status === 'ok' ? event.data.detail : null
  const eventName = detail?.clubEvent.name ?? list?.items.at(0)?.eventName ?? null
  const categories = list?.categories ?? []
  const addCategories: AddEntryCategory[] = detail
    ? detail.categories.map((category) => ({
        id: category.id,
        name: category.name,
        kind: category.kind,
        birthYearFrom: category.birthYearFrom,
        birthYearTo: category.birthYearTo,
      }))
    : categories.map((category) => ({
        id: category.id,
        name: category.name,
        kind: category.kind,
        birthYearFrom: null,
        birthYearTo: null,
      }))
  const partnerClubs = (detail?.openEvent?.partnerClubs ?? []).map((club) => ({ id: club.id, name: club.name }))

  const back = (
    <div className="flex flex-wrap gap-x-4">
      <Link
        href={CLUB_OPEN_EVENTS_HREF}
        className="inline-flex min-h-11 items-center text-sm underline underline-offset-4"
      >
        {t('open_events.entries.list.back')}
      </Link>
      <Link
        href={openEventSetupHref(clubEventId)}
        className="inline-flex min-h-11 items-center text-sm underline underline-offset-4"
        data-testid="open-entries-setup-link"
      >
        {t('open_events.entries.list.setup')}
      </Link>
      <Link
        href={clubStartListPrintHref(clubEventId)}
        className="inline-flex min-h-11 items-center text-sm underline underline-offset-4"
        data-testid="open-entries-start-list-link"
      >
        {t('open_events.entries.list.startList')}
      </Link>
      <Link
        href={clubCheckInHref(clubEventId)}
        className="inline-flex min-h-11 items-center text-sm underline underline-offset-4"
        data-testid="open-entries-check-in-link"
      >
        {t('open_events.entries.list.checkIn')}
      </Link>
      <Link
        href={clubStandingsHref(clubEventId)}
        className="inline-flex min-h-11 items-center text-sm underline underline-offset-4"
        data-testid="open-entries-standings-link"
      >
        {t('open_events.entries.list.standings')}
      </Link>
    </div>
  )

  if (load === null) {
    return (
      <section className="flex flex-col gap-3" data-testid="open-entries-forbidden">
        {back}
        <p className="text-muted-foreground">{t('open_events.entries.noAccess')}</p>
      </section>
    )
  }
  if (load?.status === 'not_found') {
    return (
      <section className="flex flex-col gap-3" data-testid="open-entries-not-found">
        {back}
        <h1 className="text-xl font-semibold">{t('open_events.entries.list.notFoundTitle')}</h1>
        <p className="text-muted-foreground">{t('open_events.errors.open_event_not_found')}</p>
      </section>
    )
  }

  let body: React.ReactNode
  if (!list && query.isFetching) {
    body = <MemberSkeleton shape="rows" label={t('open_events.club.loading')} />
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
  } else if (list.items.length === 0) {
    body = (
      <p className="text-muted-foreground" data-testid="open-entries-empty">
        {t(q || categoryId ? 'open_events.entries.list.emptyFiltered' : `open_events.entries.list.empty.${tab}`)}
      </p>
    )
  } else {
    body = (
      <ul className="flex flex-col gap-3">
        {list.items.map((item) => (
          <EntryCard key={item.id} item={item} />
        ))}
      </ul>
    )
  }

  return (
    <section
      className="flex flex-col gap-4"
      aria-labelledby={headingId}
      aria-busy={query.isFetching}
      data-testid="open-entries-list"
      data-tab={tab}
    >
      {back}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 id={headingId} className="text-xl font-semibold break-words">
            {t('open_events.entries.list.title')}
          </h1>
          {eventName ? <p className="text-muted-foreground break-words">{eventName}</p> : null}
        </div>
        <Button
          type="button"
          className="min-h-11"
          data-testid="open-entries-add"
          disabled={addCategories.length === 0}
          onClick={() => {
            setAdded(null)
            setAdding(true)
          }}
        >
          {t('open_events.entries.list.add')}
        </Button>
      </div>
      {added ? (
        <Alert style="light" status="success" data-testid="open-entries-added">
          <AlertDescription>
            <span className="flex flex-wrap items-center gap-2">
              <span>{t('open_events.entries.add.done')}</span>
              <Link
                href={clubEntryHref(added)}
                className="inline-flex min-h-11 items-center underline underline-offset-4"
              >
                {t('open_events.entries.add.open')}
              </Link>
            </span>
          </AlertDescription>
        </Alert>
      ) : null}
      <PaidAfterClose clubEventId={clubEventId} />
      <CategoryChips
        categories={categories}
        categoryId={categoryId}
        onChange={(next) => {
          setCategoryId(next)
        }}
      />
      <EntryTabs tab={tab} onChange={setTab} panelId={panelId} idPrefix="open-entries" />
      <div id={panelId} role="tabpanel" aria-labelledby={`open-entries-tab-${tab}`} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <label htmlFor="open-entries-search" className="text-sm font-medium">
            {t('open_events.entries.list.search')}
          </label>
          <input
            id="open-entries-search"
            type="search"
            className={FIELD_CLASS}
            value={search}
            maxLength={100}
            onChange={(changeEvent) => {
              setSearch(changeEvent.target.value)
            }}
          />
        </div>
        {body}
        {list && list.total > list.items.length ? (
          <p className="text-muted-foreground text-sm">
            {t('open_events.entries.list.more', { shown: list.items.length, total: list.total })}
          </p>
        ) : null}
      </div>
      {adding ? (
        <AddEntrySheet
          clubEventId={clubEventId}
          categories={addCategories}
          partnerClubs={partnerClubs}
          open
          onOpenChange={(open) => {
            if (!open) setAdding(false)
          }}
          onAdded={(id) => {
            setAdding(false)
            setAdded(id)
            void queryClient.invalidateQueries({ queryKey: [ENTRIES_QUERY_KEY] })
            void queryClient.invalidateQueries({ queryKey: [ENTRIES_SUMMARY_QUERY_KEY] })
          }}
        />
      ) : null}
    </section>
  )
}

export function EntriesListPage({ clubEventId }: { clubEventId: string }) {
  return <OpenEventsClubFrame>{() => <Entries clubEventId={clubEventId} />}</OpenEventsClubFrame>
}
