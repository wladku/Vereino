'use client'
// "Documents" of one person (participation declarations spec *UI* row `/club/wards/[personId]` and `/club/profile`,
// J-PD06, REQ-PD08; #1697), on `people`'s spots `vereino:club:ward:sections` (a ward) and `vereino:club:profile:sections`
// (the member themself): each document that applies to the person with its state — confirmed with the date and
// **Download confirmation**, or awaiting with a link to read and confirm. The section checks `club_documents.confirm`
// before its first read and hides when refused or when the person is not the caller's (404). Loading, empty and error
// with retry; `hideWhenEmpty` (the profile) renders nothing for a member nothing applies to.
import type * as React from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { ErrorMessage } from '@open-mercato/ui/backend/detail'
import { Button } from '@open-mercato/ui/primitives/button'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { MemberSkeleton, StatusTag } from '@vereino/ui'
import {
  CONFIRM_FEATURE,
  FEATURE_QUERY_KEY,
  PERSON_QUERY_KEY,
  confirmationPrintHref,
  documentHref,
  fetchMyDocuments,
  formatDate,
  holdsFeature,
  kindKey,
  type MemberDocument,
} from './documents-client'

function PersonDocumentRow({
  document,
  personId,
  timeZone,
}: {
  document: MemberDocument
  personId: string
  timeZone: string | null
}) {
  const t = useT()
  const locale = useLocale()
  const subject = document.subjects.find((candidate) => candidate.personId === personId)
  const confirmation = subject?.confirmation ?? null
  let tag: React.ReactNode
  if (confirmation) {
    tag = (
      <StatusTag status="success">
        {t('club_documents.member.person.confirmedOn', {
          date: formatDate(confirmation.confirmedAt, locale, timeZone),
        })}
      </StatusTag>
    )
  } else if (subject?.canConfirm) {
    tag = <StatusTag status="warning">{t('club_documents.member.state.awaiting')}</StatusTag>
  } else if (document.status === 'archived') {
    tag = <StatusTag status="closed">{t('club_documents.member.state.archived')}</StatusTag>
  } else {
    tag = <StatusTag status="neutral">{t('club_documents.member.detail.waiting')}</StatusTag>
  }
  return (
    <li
      className="flex flex-col gap-2 border-b pb-3 last:border-b-0 last:pb-0"
      data-testid="club-person-documents-row"
      data-document-id={document.id}
      data-state={confirmation ? 'confirmed' : 'missing'}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <Link
          href={documentHref(document.id)}
          className="text-primary inline-flex min-h-11 items-center font-medium break-words underline"
        >
          {document.title}
        </Link>
        {tag}
      </div>
      <span className="text-muted-foreground text-sm">{t(kindKey(document.kind))}</span>
      {confirmation ? (
        <Link
          href={confirmationPrintHref(confirmation.id)}
          className="text-primary inline-flex min-h-11 items-center self-start text-sm underline"
          data-testid="club-person-documents-print"
        >
          {t('club_documents.member.detail.download')}
        </Link>
      ) : null}
    </li>
  )
}

export function PersonDocumentsSection({
  personId,
  timeZone,
  hideWhenEmpty = false,
}: {
  personId: string
  timeZone: string | null
  hideWhenEmpty?: boolean
}) {
  const t = useT()
  const granted = useQuery({
    queryKey: [FEATURE_QUERY_KEY, CONFIRM_FEATURE],
    queryFn: () => holdsFeature(CONFIRM_FEATURE),
    retry: false,
  })
  const documents = useQuery({
    queryKey: [PERSON_QUERY_KEY, personId],
    queryFn: () => fetchMyDocuments(personId),
    enabled: granted.data === true,
    retry: false,
  })
  if (granted.data !== true) return null
  if (documents.data === null) return null
  const items = documents.data ?? []
  if (hideWhenEmpty && !documents.isLoading && !documents.isError && items.length === 0) return null
  const headingId = `club-person-documents-${personId}`
  let body: React.ReactNode
  if (documents.isLoading) {
    body = <MemberSkeleton shape="rows" count={2} label={t('club_documents.member.person.loading')} />
  } else if (documents.isError) {
    body = (
      <ErrorMessage
        label={t('club_documents.member.person.error')}
        action={
          <Button type="button" variant="outline" className="min-h-11" onClick={() => void documents.refetch()}>
            {t('club_documents.member.actions.retry')}
          </Button>
        }
      />
    )
  } else if (items.length === 0) {
    body = <p className="text-muted-foreground text-sm">{t('club_documents.member.list.empty')}</p>
  } else {
    body = (
      <ul className="flex flex-col gap-3">
        {items.map((document) => (
          <PersonDocumentRow key={document.id} document={document} personId={personId} timeZone={timeZone} />
        ))}
      </ul>
    )
  }
  return (
    <section
      aria-labelledby={headingId}
      className="bg-card flex flex-col gap-3 rounded-lg border p-4"
      data-testid="club-person-documents"
      data-person-id={personId}
    >
      <h2 id={headingId} className="text-lg font-semibold">
        {t('club_documents.member.person.title')}
      </h2>
      {body}
    </section>
  )
}
