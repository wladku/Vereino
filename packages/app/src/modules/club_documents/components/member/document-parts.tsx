'use client'
// Shared pieces of the `club_documents` member pages and widgets (participation declarations spec *UI*; #1697): the
// document's state tag (`warning` awaiting, `success` confirmed, `closed` archived, `neutral` not asking; never `brand`,
// which fails axe contrast), the scope label and the body as plain-text paragraphs (16 px, wraps at 375 px, never HTML).
import * as React from 'react'
import { StatusTag } from '@vereino/ui'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { bodyParagraphs, type MemberDocument } from './documents-client'

type Translate = (key: string, params?: Record<string, string | number>) => string

/** "Whole club", or the section's or group's name. */
export function scopeLabel(t: Translate, document: { scopeKind: string; scopeName: string | null }): string {
  if (document.scopeKind === 'club' || !document.scopeName) return t('club_documents.member.scope.club')
  return document.scopeName
}

export function DocumentStateTag({ document }: { document: MemberDocument }) {
  const t = useT()
  if (document.awaiting) {
    return (
      <StatusTag status="warning" data-testid="club-documents-state">
        {t('club_documents.member.state.awaiting')}
      </StatusTag>
    )
  }
  if (document.status === 'archived') {
    return (
      <StatusTag status="closed" data-testid="club-documents-state">
        {t('club_documents.member.state.archived')}
      </StatusTag>
    )
  }
  if (document.subjects.length > 0 && document.subjects.every((subject) => subject.state === 'confirmed')) {
    return (
      <StatusTag status="success" data-testid="club-documents-state">
        {t('club_documents.member.state.confirmed')}
      </StatusTag>
    )
  }
  return (
    <StatusTag status="neutral" data-testid="club-documents-state">
      {t('club_documents.member.state.notAsking')}
    </StatusTag>
  )
}

/** The club's text as typed: paragraphs split at blank lines, single line breaks kept; React text only, never HTML. */
export function DocumentBody({ body, testId }: { body: string | null; testId?: string }) {
  const paragraphs = bodyParagraphs(body)
  return (
    <div className="flex max-w-prose flex-col gap-3 text-base leading-relaxed" data-testid={testId}>
      {paragraphs.map((paragraph, index) => (
        <p key={index} className="whitespace-pre-line break-words">
          {paragraph}
        </p>
      ))}
    </div>
  )
}
