'use client'
// `/club/documents/confirmations/[id]/print` — a confirmation on A4 (participation declarations spec *UI* →
// `/club/documents/confirmations/[id]/print`, J-PD06, REQ-PD08; #1697): the club and the reference number, "Confirmation
// of having read a document", the document (title, kind, version and its date), the subject (name and birth year only,
// never the birth date or PESEL), the confirmer ("guardian (data deleted)" once erased), the role, the channel, the time
// in the club's zone, the hash label and the version's full text. Read by the adult subject, a guardian or the club
// administrator; anyone else gets the no-access state.
import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import {
  CONFIRMATION_PRINT_QUERY_KEY,
  DOCUMENTS_HREF,
  fetchConfirmationPrint,
  formatDate,
  formatDateTime,
  kindKey,
  type ConfirmationPrint,
} from '../member/documents-client'
import { PrintBody, PrintShell } from './PrintShell'

function roleKey(role: string | null): string | null {
  return role === 'guardian' || role === 'self' || role === 'staff' ? `club_documents.print.role.${role}` : null
}

function channelKey(channel: string): string {
  return `club_documents.print.channel.${channel === 'paper' || channel === 'signup' ? channel : 'app'}`
}

function Sheet({ data }: { data: ConfirmationPrint }) {
  const t = useT()
  const locale = useLocale()
  const role = roleKey(data.byRole)
  const confirmer = data.confirmer
    ? data.confirmer.erased || !data.confirmer.name
      ? t('club_documents.print.confirmerErased')
      : data.confirmer.name
    : t('club_documents.print.unknown')
  const rows: Array<{ label: string; value: string; testId: string }> = [
    {
      label: t('club_documents.print.confirmation.document'),
      value: t('club_documents.print.confirmation.documentValue', {
        title: data.document.title,
        kind: t(kindKey(data.document.kind)),
        number: data.version.number,
        date: formatDate(data.version.publishedAt, locale, data.timeZone),
      }),
      testId: 'club-confirmation-print-document',
    },
    {
      label: t('club_documents.print.confirmation.subject'),
      value:
        data.subject.birthYear !== null
          ? t('club_documents.print.confirmation.subjectValue', {
              name: data.subject.name ?? t('club_documents.print.unknown'),
              year: String(data.subject.birthYear),
            })
          : (data.subject.name ?? t('club_documents.print.unknown')),
      testId: 'club-confirmation-print-subject',
    },
    {
      label: t('club_documents.print.confirmation.confirmer'),
      value: [
        confirmer,
        role ? t(role) : null,
        t(channelKey(data.channel)),
        `${formatDateTime(data.confirmedAt, locale, data.timeZone)} (${data.timeZone})`,
      ]
        .filter(Boolean)
        .join(', '),
      testId: 'club-confirmation-print-confirmer',
    },
    {
      label: t('club_documents.print.hash'),
      value: data.hashLabel,
      testId: 'club-confirmation-print-hash',
    },
  ]
  return (
    <article
      data-print-sheet
      className="bg-background text-foreground flex flex-col gap-4 text-sm"
      data-testid="club-confirmation-print-sheet"
    >
      <header className="flex flex-wrap items-start justify-between gap-2">
        <span className="font-semibold" data-testid="club-confirmation-print-club">
          {data.clubName ?? ''}
        </span>
        <span data-testid="club-confirmation-print-reference">
          {t('club_documents.print.confirmation.reference', { reference: data.reference })}
        </span>
      </header>
      <h1 className="text-lg font-bold">{t('club_documents.print.confirmation.title')}</h1>
      <dl className="flex flex-col gap-2">
        {rows.map((row) => (
          <div key={row.testId} className="flex flex-col sm:flex-row sm:gap-2" data-testid={row.testId}>
            <dt className="font-semibold sm:w-48 sm:shrink-0">{row.label}</dt>
            <dd className="break-words">{row.value}</dd>
          </div>
        ))}
      </dl>
      <h2 className="border-t pt-3 font-semibold">{t('club_documents.print.bodyHeading')}</h2>
      <PrintBody body={data.version.body} testId="club-confirmation-print-body" />
    </article>
  )
}

export function ConfirmationPrintPage({ id }: { id: string }) {
  const t = useT()
  const query = useQuery({
    queryKey: [CONFIRMATION_PRINT_QUERY_KEY, id],
    queryFn: () => fetchConfirmationPrint(id),
    retry: false,
  })
  const fileName = React.useCallback(
    (data: ConfirmationPrint) => t('club_documents.print.confirmation.fileName', { reference: data.reference }),
    [t],
  )
  return (
    <PrintShell load={query} fileName={fileName} backHref={DOCUMENTS_HREF} testId="club-confirmation-print">
      {(data) => <Sheet data={data} />}
    </PrintShell>
  )
}
