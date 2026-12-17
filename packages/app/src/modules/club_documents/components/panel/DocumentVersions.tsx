'use client'
// The versions of a document in the panel editor (participation declarations spec *UI and Interaction Contracts*,
// J-PD05; REQ-PD01, REQ-PD02, REQ-PD14; #1697), newest first: the number, the publish time, whether it asked everyone
// again or was a correction with its reason, and "Print", which opens the printable version for a paper signature
// (`/club/documents/versions/<id>/print`) in a new tab.
import * as React from 'react'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { StatusTag, browserTimeZone, useClubTimeZone } from '@vereino/ui'
import { instantLabel, versionPrintHref, type VersionRow } from './panel-client'

export function DocumentVersions({
  versions,
  currentVersionId,
}: {
  versions: VersionRow[]
  currentVersionId: string | null
}) {
  const t = useT()
  const locale = useLocale()
  const timeZone = useClubTimeZone() ?? browserTimeZone()
  const headingId = React.useId()
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3" data-testid="club-documents-versions">
      <h2 id={headingId} className="text-lg font-semibold">
        {t('club_documents.panel.versions.title')}
      </h2>
      {versions.length === 0 ? (
        <p className="text-muted-foreground text-sm" data-testid="club-documents-versions-empty">
          {t('club_documents.panel.versions.empty')}
        </p>
      ) : (
        <ul className="divide-border flex flex-col divide-y rounded-lg border">
          {versions.map((version) => (
            <li
              key={version.id}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
              data-testid={`club-documents-version-${String(version.number)}`}
            >
              <div className="flex min-w-0 flex-col gap-1">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">
                    {t('club_documents.panel.version.number', { number: version.number })}
                  </span>
                  {version.id === currentVersionId ? (
                    <StatusTag status="info">{t('club_documents.panel.versions.current')}</StatusTag>
                  ) : null}
                </span>
                <span className="text-muted-foreground text-sm">
                  {t('club_documents.panel.versions.published', {
                    date: instantLabel(version.publishedAt, locale, timeZone),
                  })}
                </span>
                <span
                  className="text-sm break-words"
                  data-testid={`club-documents-version-${String(version.number)}-kind`}
                >
                  {version.asksAgain
                    ? t('club_documents.panel.versions.asksAgain')
                    : t('club_documents.panel.versions.correction', { reason: version.changeReason ?? '' })}
                </span>
              </div>
              <a
                href={versionPrintHref(version.id)}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary text-sm font-medium underline-offset-4 hover:underline"
                data-testid={`club-documents-version-${String(version.number)}-print`}
              >
                {t('club_documents.panel.versions.print')}
                <span className="sr-only">{` ${t('club_documents.panel.newTab')}`}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
