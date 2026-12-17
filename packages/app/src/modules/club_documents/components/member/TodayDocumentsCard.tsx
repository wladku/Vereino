'use client'
// The "Documents to confirm" card of `/club` — Today (participation declarations spec *UI* row Today card, J-PD02 step
// 1, REQ-PD03; #1697): "N documents to confirm", linking to `/club/documents`. The card checks `club_documents.confirm`
// before its first read (the spot mounts it whatever its features; lesson `club-spot-widgets-hide-themselves-when-
// refused`), so Today raises no refused call (#483). Hidden while loading (most members have nothing to confirm, so
// a skeleton would flash a tile that then disappears), at 0, when refused and on an error (no toast).
import * as React from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { StatusTag } from '@vereino/ui'
import {
  CONFIRM_FEATURE,
  DOCUMENTS_HREF,
  FEATURE_QUERY_KEY,
  PENDING_QUERY_KEY,
  fetchPendingCount,
  holdsFeature,
  pluralForm,
} from './documents-client'

export function TodayDocumentsCard() {
  const t = useT()
  const locale = useLocale()
  const granted = useQuery({
    queryKey: [FEATURE_QUERY_KEY, CONFIRM_FEATURE],
    queryFn: () => holdsFeature(CONFIRM_FEATURE),
    retry: false,
  })
  const pending = useQuery({
    queryKey: [PENDING_QUERY_KEY],
    queryFn: fetchPendingCount,
    enabled: granted.data === true,
    retry: false,
  })
  if (granted.data !== true) return null
  const count = pending.data
  if (pending.isError || typeof count !== 'number' || count <= 0) return null
  return (
    <section
      aria-labelledby="club-today-documents"
      className="bg-card flex h-full flex-col gap-3 rounded-lg border p-4"
      data-testid="club-today-documents"
      data-count={String(count)}
    >
      <h2 id="club-today-documents" className="font-semibold">
        {t('club_documents.today.title')}
      </h2>
      <Link
        href={DOCUMENTS_HREF}
        className="focus-visible:ring-ring inline-flex min-h-11 items-center self-start rounded-md focus-visible:ring-2 focus-visible:outline-none"
        data-testid="club-today-documents-link"
      >
        <StatusTag status="warning">
          {t(`club_documents.today.count.${pluralForm(locale, count)}`, { count })}
        </StatusTag>
      </Link>
    </section>
  )
}
