'use client'
// `/club/all` — "All clubs" (guardian account spec J-GA04, REQ-GA04, BR-GA9, *`/club/all`*; #1141): what needs action
// in every club of the person's own account, grouped by club, and the agenda of the next 14 days with each session's
// club. Each row opens its page in its own club: the current club's page directly, another club's through a
// single-use switch code (the person confirms there with "Continue as …"). A club that could not be read shows its own
// error block with "Try again"; the others still show. A person with an account in one club only never sees the page:
// it sends them to Today. Refetches on focus; no write actions here. Each club chip names the club in text (colour is
// never the only cue); times are shown in each session's club time zone, named when it differs from the device's.
import * as React from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { ChevronRight } from 'lucide-react'
import { ErrorMessage } from '@open-mercato/ui/backend/detail'
import { Alert } from '@open-mercato/ui/primitives/alert'
import { Button } from '@open-mercato/ui/primitives/button'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { addCalendarDays, calendarDateInZone, type ClubAccent } from '@vereino/core'
import { ClubAccentRoot, MemberSkeleton, StatusTag, vocabularyT } from '@vereino/ui'
import { AllClubsFrame } from './AllClubsFrame'
import {
  fetchAllClubsActions,
  fetchAllClubsCalendar,
  fetchLinkedClubs,
  openInClub,
  type AllClubsAction,
  type AllClubsCalendarItem,
  type AllClubsClub,
} from './account-links-client'

const AGENDA_DAYS = 14
const ROW_CLASS =
  'hover:bg-accent focus-visible:focus-indicator flex min-h-12 w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm outline-none disabled:opacity-60'

function deviceTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone
}

/**
 * A club's short name on its own accent colour, as text (the name is the cue, the colour only helps). `narrow` keeps
 * it to 6 rem on phones, where the agenda row needs the width for the title (#1312).
 */
function ClubChip({ shortName, accent, narrow }: { shortName: string; accent: ClubAccent | null; narrow?: boolean }) {
  return (
    <ClubAccentRoot
      accent={accent}
      className={`bg-club-accent text-club-accent-foreground ${narrow ? 'max-w-24 sm:max-w-40' : 'max-w-40'} inline-flex shrink-0 items-center rounded px-2 py-0.5 text-xs font-semibold`}
    >
      <span className="truncate" data-testid="all-clubs-chip">
        {shortName}
      </span>
    </ClubAccentRoot>
  )
}

function formatDueDate(value: string, locale: string): string {
  const date = new Date(`${value}T12:00:00Z`)
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'numeric', timeZone: 'UTC' }).format(date)
}

/** Opens a row's page in its club and reports a failure to get a code. */
function useOpenInClub() {
  const [opening, setOpening] = React.useState<string | null>(null)
  const [failed, setFailed] = React.useState(false)
  const open = async (key: string, club: { membershipId: string; current: boolean }, path: string) => {
    setOpening(key)
    setFailed(false)
    if (!(await openInClub(club, path))) {
      setOpening(null)
      setFailed(true)
    }
  }
  return { opening, failed, open }
}

function ClubUnavailable({ club, onRetry }: { club: AllClubsClub; onRetry: () => void }) {
  const t = useT()
  return (
    <Alert style="light" status="warning" data-testid="all-clubs-club-unavailable" data-club={club.membershipId}>
      <div className="flex flex-col gap-2">
        <p>{t('account_links.all.clubUnavailable', { club: club.shortName || club.name })}</p>
        <div>
          <Button type="button" variant="outline" className="min-h-11" onClick={onRetry}>
            {t('account_links.all.retry')}
          </Button>
        </div>
      </div>
    </Alert>
  )
}

function TodoSection({
  clubs,
  onRetry,
  openRow,
}: {
  clubs: Array<AllClubsClub & { items: AllClubsAction[] }>
  onRetry: () => void
  openRow: ReturnType<typeof useOpenInClub>
}) {
  const t = useT()
  const locale = useLocale()
  const withItems = clubs.filter((club) => club.state === 'unavailable' || club.items.length > 0)
  return (
    <section aria-labelledby="all-clubs-todo" className="flex flex-col gap-2" data-testid="all-clubs-todo">
      <h2 id="all-clubs-todo" className="text-base font-semibold">
        {t('account_links.all.todo.title')}
      </h2>
      {withItems.length === 0 ? (
        <p className="text-muted-foreground text-sm" data-testid="all-clubs-todo-empty">
          {t('account_links.all.todo.empty')}
        </p>
      ) : (
        withItems.map((club) => (
          <div key={club.membershipId} className="flex flex-col gap-1" data-testid="all-clubs-todo-club">
            <h3 className="sr-only">{club.shortName || club.name}</h3>
            {club.state === 'unavailable' ? (
              <ClubUnavailable club={club} onRetry={onRetry} />
            ) : (
              <ul className="flex flex-col">
                {club.items.map((item) => {
                  const key = `${club.membershipId}:${item.kind}`
                  // Each club's part in that club's words (section vocabulary spec REQ-SV10, #1683).
                  const clubT = vocabularyT(t, club.vocabulary)
                  return (
                    <li key={key}>
                      <button
                        type="button"
                        className={ROW_CLASS}
                        disabled={openRow.opening !== null}
                        onClick={() => void openRow.open(key, club, item.path)}
                        data-testid="all-clubs-todo-item"
                        data-kind={item.kind}
                        data-club={club.membershipId}
                        aria-description={
                          club.current ? undefined : t('account_links.all.opensIn', { club: club.shortName })
                        }
                      >
                        <ClubChip shortName={club.shortName || club.name} accent={club.accent} />
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span>{clubT(`account_links.all.kind.${item.kind}`, { count: item.count })}</span>
                          {item.detail || item.dueDate ? (
                            <span className="text-muted-foreground text-xs">
                              {[
                                item.detail,
                                item.dueDate
                                  ? t('account_links.all.due', { date: formatDueDate(item.dueDate, locale) })
                                  : null,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </span>
                          ) : null}
                        </span>
                        {openRow.opening === key ? (
                          <span className="text-muted-foreground text-xs">{t('account_links.all.opening')}</span>
                        ) : (
                          <ChevronRight className="text-muted-foreground size-4 shrink-0" aria-hidden />
                        )}
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        ))
      )}
    </section>
  )
}

type AgendaDay = { date: string; items: AllClubsCalendarItem[] }

function agendaDays(items: readonly AllClubsCalendarItem[]): AgendaDay[] {
  const days: AgendaDay[] = []
  for (const item of items) {
    const date = calendarDateInZone(new Date(item.startsAt), item.timezone)
    const last = days.at(-1)
    if (last?.date === date) last.items.push(item)
    else days.push({ date, items: [item] })
  }
  return days
}

function AgendaSection({
  clubs,
  items,
  onRetry,
  openRow,
}: {
  clubs: AllClubsClub[]
  items: AllClubsCalendarItem[]
  onRetry: () => void
  openRow: ReturnType<typeof useOpenInClub>
}) {
  const t = useT()
  const locale = useLocale()
  const device = deviceTimeZone()
  const clubById = new Map(clubs.map((club) => [club.membershipId, club]))
  const unavailable = clubs.filter((club) => club.state === 'unavailable')
  const dayLabel = (date: string) =>
    new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', month: 'numeric', timeZone: 'UTC' }).format(
      new Date(`${date}T12:00:00Z`),
    )
  const timeLabel = (item: AllClubsCalendarItem) =>
    new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', timeZone: item.timezone }).format(
      new Date(item.startsAt),
    )
  return (
    <section aria-labelledby="all-clubs-agenda" className="flex flex-col gap-2" data-testid="all-clubs-agenda">
      <h2 id="all-clubs-agenda" className="text-base font-semibold">
        {t('account_links.all.agenda.title')}
      </h2>
      {unavailable.map((club) => (
        <ClubUnavailable key={club.membershipId} club={club} onRetry={onRetry} />
      ))}
      {items.length === 0 ? (
        <div className="flex flex-col gap-2" data-testid="all-clubs-agenda-empty">
          <p className="text-muted-foreground text-sm">{t('account_links.all.agenda.empty')}</p>
          <div>
            <Button asChild variant="outline" className="min-h-11">
              <Link href="/club/calendar">{t('account_links.all.agenda.openCalendar')}</Link>
            </Button>
          </div>
        </div>
      ) : (
        agendaDays(items).map((day) => (
          <div key={day.date} className="flex flex-col gap-1">
            <h3 className="text-muted-foreground px-3 text-xs font-medium uppercase">{dayLabel(day.date)}</h3>
            <ul className="flex flex-col">
              {day.items.map((item) => {
                const club = clubById.get(item.membershipId)
                const key = `${item.membershipId}:${item.occurrenceId}`
                if (!club) return null
                const clubT = vocabularyT(t, club.vocabulary)
                return (
                  <li key={key}>
                    <button
                      type="button"
                      className={ROW_CLASS}
                      disabled={openRow.opening !== null}
                      onClick={() => void openRow.open(key, club, item.path)}
                      data-testid="all-clubs-agenda-item"
                      data-club={item.membershipId}
                      aria-description={
                        club.current ? undefined : t('account_links.all.opensIn', { club: club.shortName })
                      }
                    >
                      <span className="w-12 shrink-0 tabular-nums">{timeLabel(item)}</span>
                      <ClubChip shortName={item.clubShortName || club.name} accent={club.accent} narrow />
                      {/* The title wraps instead of truncating, and the cancelled tag sits under it, so at 375 px the
                          whole title stays readable next to the time and the chip (#1312). */}
                      <span className="flex min-w-0 flex-1 flex-col items-start gap-0.5">
                        <span
                          className={item.cancelled ? 'break-words line-through' : 'break-words'}
                          data-testid="all-clubs-agenda-title"
                        >
                          {item.title}
                        </span>
                        {item.cancelled ? (
                          <StatusTag status="canceled">{t('account_links.all.agenda.cancelled')}</StatusTag>
                        ) : null}
                        <span className="text-muted-foreground text-xs">
                          {[
                            item.personFirstName
                              ? clubT('account_links.all.agenda.for', { names: item.personFirstName })
                              : null,
                            item.timezone !== device
                              ? t('account_links.all.agenda.timeZone', { zone: item.timezone })
                              : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      </span>
                      {openRow.opening === key ? (
                        <span className="text-muted-foreground text-xs">{t('account_links.all.opening')}</span>
                      ) : (
                        <ChevronRight className="text-muted-foreground size-4 shrink-0" aria-hidden />
                      )}
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        ))
      )}
    </section>
  )
}

function useOnline(): boolean {
  const [online, setOnline] = React.useState(true)
  React.useEffect(() => {
    const update = () => {
      setOnline(navigator.onLine)
    }
    update()
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])
  return online
}

class AllClubsLoadError extends Error {}

function AllClubsContent() {
  const t = useT()
  const router = useRouter()
  const online = useOnline()
  const openRow = useOpenInClub()
  const [range] = React.useState(() => {
    const from = calendarDateInZone(new Date(), deviceTimeZone())
    return { from, to: addCalendarDays(from, AGENDA_DAYS - 1) }
  })
  const linked = useQuery({
    queryKey: ['account-links-me'],
    queryFn: async () => {
      const result = await fetchLinkedClubs()
      if (!result.ok) throw new AllClubsLoadError(String(result.status))
      return result.value.clubs
    },
  })
  const enabled = (linked.data?.length ?? 0) >= 2
  const actions = useQuery({
    queryKey: ['account-links-all-actions'],
    enabled,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const result = await fetchAllClubsActions()
      if (!result.ok) throw new AllClubsLoadError(String(result.status))
      return result.value
    },
  })
  const calendar = useQuery({
    queryKey: ['account-links-all-calendar', range.from, range.to],
    enabled,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const result = await fetchAllClubsCalendar(range.from, range.to)
      if (!result.ok) throw new AllClubsLoadError(String(result.status))
      return result.value
    },
  })

  // A person with one club only (or while account links are off) never sees the page (DD-GA11).
  React.useEffect(() => {
    if (linked.data && linked.data.length < 2) router.replace('/club')
  }, [linked.data, router])

  const retry = () => {
    void actions.refetch()
    void calendar.refetch()
  }

  let body: React.ReactNode
  if (linked.isPending || (enabled && (actions.isPending || calendar.isPending)) || (linked.data && !enabled)) {
    body = <MemberSkeleton shape="rows" label={t('account_links.club.loading')} />
  } else if (linked.isError || !actions.data || !calendar.data) {
    body = (
      <ErrorMessage
        label={t('account_links.all.loadError')}
        action={
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={() => {
              void linked.refetch()
              retry()
            }}
          >
            {t('account_links.all.retry')}
          </Button>
        }
      />
    )
  } else {
    body = (
      <>
        <TodoSection clubs={actions.data.clubs} onRetry={retry} openRow={openRow} />
        <AgendaSection clubs={calendar.data.clubs} items={calendar.data.items} onRetry={retry} openRow={openRow} />
      </>
    )
  }

  return (
    <div className="flex flex-col gap-6" data-testid="all-clubs-page">
      <div className="flex flex-col gap-1">
        <Link
          href="/club"
          className="text-muted-foreground focus-visible:focus-indicator inline-flex min-h-11 items-center self-start rounded-md text-sm underline-offset-4 outline-none hover:underline"
        >
          {t('account_links.all.back')}
        </Link>
        <h1 className="text-xl font-semibold">{t('account_links.all.title')}</h1>
      </div>
      {!online ? (
        <Alert style="light" status="warning" data-testid="all-clubs-offline">
          {t('account_links.all.offline')}
        </Alert>
      ) : null}
      {openRow.failed ? (
        <p role="alert" className="text-destructive text-sm" data-testid="all-clubs-open-error">
          {t('account_links.all.openError')}
        </p>
      ) : null}
      {body}
    </div>
  )
}

export function AllClubsPage() {
  return (
    <AllClubsFrame>
      <AllClubsContent />
    </AllClubsFrame>
  )
}
