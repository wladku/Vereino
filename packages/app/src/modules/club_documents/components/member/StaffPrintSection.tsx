'use client'
// "Documents to print" on `/club/documents` (participation declarations spec REQ-PD14; phase 2, #1698): the published
// documents the caller may print as a blank version for a paper signature — the administrator and the treasurer all,
// the section coordinator those of their sections — each with **Print**, which opens the version's A4 page. The list
// route answers every member (an empty list without a grant), so the section renders nothing for a plain member and
// nothing while it loads or when the read fails: the member's own documents stay the page's content.
import * as React from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { scopeLabel } from './document-parts'
import { kindKey } from './documents-client'
import { STAFF_DOCUMENTS_QUERY_KEY, fetchStaffDocuments, versionPrintHref } from './staff-client'

export function StaffPrintSection() {
  const t = useT()
  const query = useQuery({ queryKey: [STAFF_DOCUMENTS_QUERY_KEY], queryFn: fetchStaffDocuments, retry: false })
  const items = query.data ?? []
  if (items.length === 0) return null
  return (
    <section
      aria-labelledby="club-documents-staff-print"
      className="flex flex-col gap-3"
      data-testid="club-documents-staff-print"
    >
      <div className="flex flex-col gap-1">
        <h2 id="club-documents-staff-print" className="text-lg font-semibold">
          {t('club_documents.staff.print.title')}
        </h2>
        <p className="text-muted-foreground text-sm">{t('club_documents.staff.print.subtitle')}</p>
      </div>
      <ul className="flex flex-col gap-3">
        {items.map((document) => (
          <li
            key={document.id}
            className="bg-card flex flex-col gap-2 rounded-lg border p-4"
            data-testid="club-documents-staff-print-row"
            data-document-id={document.id}
          >
            <span className="font-medium break-words">{document.title}</span>
            <span className="text-muted-foreground text-sm">
              {[
                t(kindKey(document.kind)),
                scopeLabel(t, document),
                t('club_documents.staff.status.version', { number: document.currentVersion.number }),
              ].join(' · ')}
            </span>
            <Link
              href={versionPrintHref(document.currentVersion.id)}
              className="text-primary inline-flex min-h-11 items-center self-start text-sm underline"
              aria-label={t('club_documents.staff.print.actionFor', { title: document.title })}
              data-testid="club-documents-staff-print-open"
            >
              {t('club_documents.staff.print.action')}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
