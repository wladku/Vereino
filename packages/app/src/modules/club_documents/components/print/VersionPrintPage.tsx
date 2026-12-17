'use client'
// `/club/documents/versions/[id]/print` — a published document version on A4 for a paper signature (participation
// declarations spec *UI* row `/club/documents/versions/[id]/print`, REQ-PD14; #1697): the club, the title, the kind,
// the version and its date, the full text and blank lines for the name, the date and the signature. Club texts only, no
// person. Phase 1: the club administrator (opened with **Print** from the panel editor's versions list).
import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import {
  VERSION_PRINT_QUERY_KEY,
  fetchVersionPrint,
  formatDate,
  kindKey,
  type VersionPrint,
} from '../member/documents-client'
import { PrintBody, PrintShell } from './PrintShell'

const SIGNATURE_LINES = ['name', 'date', 'signature'] as const

function Sheet({ data }: { data: VersionPrint }) {
  const t = useT()
  const locale = useLocale()
  return (
    <article
      data-print-sheet
      className="bg-background text-foreground flex flex-col gap-4 text-sm"
      data-testid="club-version-print-sheet"
    >
      <header className="font-semibold" data-testid="club-version-print-club">
        {data.clubName ?? ''}
      </header>
      <div className="flex flex-col gap-1">
        <h1 className="text-lg font-bold break-words" data-testid="club-version-print-title">
          {data.documentTitle}
        </h1>
        <p data-testid="club-version-print-version">
          {t('club_documents.print.version.meta', {
            kind: t(kindKey(data.kind)),
            number: data.number,
            date: formatDate(data.publishedAt, locale, data.timeZone),
          })}
        </p>
      </div>
      <PrintBody body={data.body} testId="club-version-print-body" />
      <div className="mt-6 flex break-inside-avoid flex-col gap-6" data-testid="club-version-print-signature">
        {SIGNATURE_LINES.map((line) => (
          <div key={line} className="flex flex-col gap-1">
            <div className="border-foreground h-8 border-b border-dotted" aria-hidden="true" />
            <span className="text-muted-foreground text-xs">{t(`club_documents.print.version.lines.${line}`)}</span>
          </div>
        ))}
      </div>
      <p className="text-muted-foreground text-xs" data-testid="club-version-print-hash">
        {t('club_documents.print.hash')}: {data.hashLabel}
      </p>
    </article>
  )
}

const noSubscription = () => () => {}

function openedFromPanel(): boolean {
  try {
    return new URL(document.referrer).pathname.startsWith('/backend')
  } catch {
    return false
  }
}

export function VersionPrintPage({ id }: { id: string }) {
  const t = useT()
  const query = useQuery({
    queryKey: [VERSION_PRINT_QUERY_KEY, id],
    queryFn: () => fetchVersionPrint(id),
    retry: false,
  })
  const fileName = React.useCallback(
    (data: VersionPrint) =>
      t('club_documents.print.version.fileName', { title: data.documentTitle, number: data.number }),
    [t],
  )
  // Opened from the panel editor: back to it; from the phone print list (coordinator, treasurer; #1698): back to
  // `/club/documents`, never into the panel.
  const fromPanel = React.useSyncExternalStore(noSubscription, openedFromPanel, () => false)
  const backHref =
    fromPanel && query.data ? `/backend/club/documents/${encodeURIComponent(query.data.documentId)}` : '/club/documents'
  return (
    <PrintShell load={query} fileName={fileName} backHref={backHref} testId="club-version-print">
      {(data) => <Sheet data={data} />}
    </PrintShell>
  )
}
