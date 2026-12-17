'use client'
// `/club/open-events/[clubEventId]/start-list/print` — the start list on A4 (open tournaments spec M-OE5, REQ-OE12,
// DD-OE11, Q-OE08: the browser's "Print → Save as PDF" makes the file, no PDF library; #1114): one sheet per category
// with a page break between them, each headed by the club's name and logo, the event's name and date and the category,
// then the numbered entries — number, team name, club, players count, contact person, phone, fee, paid (teams);
// number, child's name, birth year, club, guardian, phone, fee, paid (individual). Contacts appear only here, in the
// organiser's export. The toolbar ("Print / Save as PDF", "Download CSV", back) and everything outside the sheets are
// hidden in print media; the document title is the PDF's file name. The page renders at 375 px too.
import * as React from 'react'
import Link from 'next/link'
import { ErrorMessage } from '@open-mercato/ui/backend/detail'
import { Alert } from '@open-mercato/ui/primitives/alert'
import { Button } from '@open-mercato/ui/primitives/button'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { useContentSecurityPolicyNonce } from '@open-mercato/ui/theme/ContentSecurityPolicyProvider'
import { MemberSkeleton, useClubVocabularyT } from '@vereino/ui'
import { clubEntriesHref, startListApi } from '../../lib/paths'
import { useStartList, type StartList, type StartListCategory } from './day-client'
import { eventDatesLabel, moneyLabel, useClubProfile } from './open-events-client'

/** Everything but the sheets is hidden in print media; each category starts on a new A4 page. */
const PRINT_CSS = `
@page { size: A4 portrait; margin: 12mm; }
@media print {
  body * { visibility: hidden; }
  [data-print-sheets], [data-print-sheets] * { visibility: visible; }
  [data-print-sheets] { position: absolute; inset: 0 auto auto 0; width: 100%; }
  [data-print-category] + [data-print-category] { break-before: page; }
  [data-print-sheets] tr { break-inside: avoid; }
}
`

function CategorySheet({
  list,
  category,
  club,
}: {
  list: StartList
  category: StartListCategory
  club: { name: string; logoUrl: string | null }
}) {
  const t = useClubVocabularyT(useT(), apiCall)
  const locale = useLocale()
  const team = category.kind === 'team'
  const columns = team
    ? ['number', 'name', 'club', 'players', 'contact', 'phone', 'fee', 'paid']
    : ['number', 'child', 'birthYear', 'club', 'guardian', 'phone', 'fee', 'paid']
  const cell = 'border-border border p-1.5 align-top'
  const paid = (feeState: string, amount: number | null) =>
    feeState === 'paid' ? t('open_events.startList.yes') : amount ? t('open_events.startList.no') : ''
  return (
    <section
      data-print-category
      className="flex flex-col gap-3"
      data-testid="open-start-list-category"
      data-category-id={category.id}
    >
      <header className="flex items-center gap-3">
        {club.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={club.logoUrl} alt="" className="h-12 w-12 object-contain" />
        ) : null}
        <div className="flex min-w-0 flex-col">
          <span className="font-semibold break-words">{club.name}</span>
          <span className="break-words">
            {list.eventName} · {eventDatesLabel(list.startsAt, list.endsAt, locale, list.timeZone)}
          </span>
        </div>
      </header>
      <h2 className="text-lg font-bold break-words">
        {category.name} · {t(`open_events.public.kind.${category.kind}`)}
      </h2>
      <div className="overflow-x-auto print:overflow-visible">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column} scope="col" className={`${cell} text-left font-semibold`}>
                  {t(`open_events.startList.columns.${column}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {category.entries.length === 0 ? (
              <tr>
                <td className={cell} colSpan={columns.length}>
                  {t('open_events.startList.emptyCategory')}
                </td>
              </tr>
            ) : (
              category.entries.map((entry) => (
                <tr key={entry.id} data-testid="open-start-list-row">
                  <td className={`${cell} tabular-nums`}>{entry.number}</td>
                  <td className={cell}>{team ? entry.teamName : entry.childName}</td>
                  {team ? (
                    <>
                      <td className={cell}>{entry.clubName ?? ''}</td>
                      <td className={`${cell} tabular-nums`}>{entry.playersCount ?? ''}</td>
                    </>
                  ) : (
                    <>
                      <td className={`${cell} tabular-nums`}>{entry.birthYear ?? ''}</td>
                      <td className={cell}>{entry.childClubName ?? ''}</td>
                    </>
                  )}
                  <td className={cell}>{entry.contactName}</td>
                  <td className={`${cell} whitespace-nowrap`}>{entry.contactPhone}</td>
                  <td className={`${cell} whitespace-nowrap tabular-nums`}>
                    {entry.feeAmount ? moneyLabel(entry.feeAmount, category.currency, locale) : ''}
                  </td>
                  <td className={cell}>{paid(entry.feeState, entry.feeAmount)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}

export function StartListPrintPage({ clubEventId }: { clubEventId: string }) {
  const t = useClubVocabularyT(useT(), apiCall)
  const nonce = useContentSecurityPolicyNonce()
  const query = useStartList(clubEventId)
  const profile = useClubProfile()
  const load = query.data
  const list = load?.status === 'ok' ? load.list : null
  const clubProfile = profile.data?.status === 'ok' ? profile.data.profile.club : null
  const club = {
    name: clubProfile?.name ?? clubProfile?.shortName ?? '',
    logoUrl: clubProfile?.logoUrl ?? null,
  }
  React.useEffect(() => {
    if (!list) return
    const previous = document.title
    document.title = `${list.eventName} — ${t('open_events.startList.title')}`
    return () => {
      document.title = previous
    }
  }, [list, t])

  let body: React.ReactNode
  if (load === null) {
    body = (
      <p className="text-muted-foreground" data-testid="open-start-list-forbidden">
        {t('open_events.entries.noAccess')}
      </p>
    )
  } else if (!load && query.isFetching) {
    body = <MemberSkeleton shape="rows" label={t('open_events.club.loading')} />
  } else if (!load) {
    body = (
      <ErrorMessage
        label={t('open_events.startList.errors.load')}
        action={
          <Button type="button" variant="outline" className="min-h-11" onClick={() => void query.refetch()}>
            {t('open_events.club.actions.retry')}
          </Button>
        }
      />
    )
  } else if (!list) {
    body = (
      <Alert style="light" status="warning" data-testid="open-start-list-not-found">
        <p className="max-w-prose">{t('open_events.errors.open_event_not_found')}</p>
      </Alert>
    )
  } else {
    body = (
      <div
        data-print-sheets
        className="bg-background text-foreground flex flex-col gap-8"
        data-testid="open-start-list"
      >
        {list.categories.map((category) => (
          <CategorySheet key={category.id} list={list} category={category} club={club} />
        ))}
      </div>
    )
  }

  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-4 p-4">
      {/* The production CSP admits an inline <style> element only with the page's nonce (Open Mercato 0.10, #498). */}
      <style nonce={nonce}>{PRINT_CSS}</style>
      <div
        className="flex flex-wrap items-center justify-between gap-2 print:hidden"
        data-testid="open-start-list-toolbar"
      >
        <Link
          href={clubEntriesHref(clubEventId, 'accepted')}
          className="text-primary inline-flex min-h-11 items-center text-sm underline"
        >
          {t('open_events.startList.back')}
        </Link>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" className="min-h-11">
            <a href={startListApi(clubEventId, 'csv')} download data-testid="open-start-list-csv">
              {t('open_events.startList.csv')}
            </a>
          </Button>
          <Button
            type="button"
            className="min-h-11"
            disabled={!list}
            onClick={() => {
              window.print()
            }}
            data-testid="open-start-list-print"
          >
            {t('open_events.startList.print')}
          </Button>
        </div>
      </div>
      {list ? <p className="text-muted-foreground text-sm print:hidden">{t('open_events.startList.hint')}</p> : null}
      <h1 className="text-xl font-semibold print:hidden">{t('open_events.startList.title')}</h1>
      {body}
    </main>
  )
}
