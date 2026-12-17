'use client'
// `/club/documents` — the documents for me and my wards (participation declarations spec *UI* row `/club/documents`,
// J-PD02 step 1, REQ-PD03; #1697): awaiting first, then confirmed, then archived. Each row shows the title, the kind,
// the scope and whom it still awaits, with a `StatusTag` (`warning` awaiting, `success` confirmed; never `brand`).
// Loading, empty ("The club asks for no documents") and error with retry. Phase 2 (#1698, REQ-PD14) adds the staff
// section "Documents to print" below (`StaffPrintSection`, nothing for a plain member).
import * as React from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { ErrorMessage } from '@open-mercato/ui/backend/detail'
import { Button } from '@open-mercato/ui/primitives/button'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { MemberSkeleton } from '@vereino/ui'
import { DocumentsClubFrame } from './DocumentsClubFrame'
import { DocumentStateTag, scopeLabel } from './document-parts'
import { StaffPrintSection } from './StaffPrintSection'
import { LIST_QUERY_KEY, documentHref, fetchMyDocuments, kindKey, type MemberDocument } from './documents-client'

type Group = 'awaiting' | 'confirmed' | 'archived'

function groupOf(document: MemberDocument): Group {
  if (document.awaiting) return 'awaiting'
  return document.status === 'archived' ? 'archived' : 'confirmed'
}

function DocumentRow({ document }: { document: MemberDocument }) {
  const t = useT()
  const awaited = document.subjects.filter((subject) => subject.canConfirm)
  return (
    <li>
      <Link
        href={documentHref(document.id)}
        className="bg-card hover:bg-muted/50 focus-visible:ring-ring flex min-h-11 flex-col gap-2 rounded-lg border p-4 focus-visible:ring-2 focus-visible:outline-none"
        data-testid="club-documents-row"
        data-document-id={document.id}
      >
        <span className="flex flex-wrap items-start justify-between gap-2">
          <span className="font-medium break-words">{document.title}</span>
          <DocumentStateTag document={document} />
        </span>
        <span className="text-muted-foreground text-sm">
          {[t(kindKey(document.kind)), scopeLabel(t, document)].join(' · ')}
        </span>
        {awaited.length > 0 ? (
          <span className="text-sm" data-testid="club-documents-row-awaited">
            {t('club_documents.member.list.awaitedFor', {
              names: awaited
                .map((subject) => subject.displayName ?? t('club_documents.member.unknownPerson'))
                .join(', '),
            })}
          </span>
        ) : null}
      </Link>
    </li>
  )
}

function DocumentsList() {
  const t = useT()
  const query = useQuery({ queryKey: [LIST_QUERY_KEY], queryFn: () => fetchMyDocuments(), retry: false })
  if (query.isLoading) return <MemberSkeleton shape="rows" label={t('club_documents.member.list.loading')} />
  if (query.isError) {
    return (
      <ErrorMessage
        label={t('club_documents.member.list.error')}
        action={
          <Button type="button" variant="outline" className="min-h-11" onClick={() => void query.refetch()}>
            {t('club_documents.member.actions.retry')}
          </Button>
        }
      />
    )
  }
  const items = query.data ?? []
  if (items.length === 0) {
    return (
      <p className="text-muted-foreground max-w-prose" data-testid="club-documents-empty">
        {t('club_documents.member.list.empty')}
      </p>
    )
  }
  const groups: Group[] = ['awaiting', 'confirmed', 'archived']
  return (
    <div className="flex flex-col gap-6">
      {groups.map((group) => {
        const rows = items.filter((item) => groupOf(item) === group)
        if (rows.length === 0) return null
        return (
          <section
            key={group}
            aria-labelledby={`club-documents-${group}`}
            className="flex flex-col gap-3"
            data-testid={`club-documents-group-${group}`}
          >
            <h2 id={`club-documents-${group}`} className="text-lg font-semibold">
              {t(`club_documents.member.list.groups.${group}`)}
            </h2>
            <ul className="flex flex-col gap-3">
              {rows.map((document) => (
                <DocumentRow key={document.id} document={document} />
              ))}
            </ul>
          </section>
        )
      })}
    </div>
  )
}

export function ClubDocumentsPage() {
  const t = useT()
  return (
    <DocumentsClubFrame>
      {() => (
        <div className="flex flex-col gap-4">
          <h1 className="text-2xl font-semibold">{t('club_documents.member.list.title')}</h1>
          <DocumentsList />
          <StaffPrintSection />
        </div>
      )}
    </DocumentsClubFrame>
  )
}
