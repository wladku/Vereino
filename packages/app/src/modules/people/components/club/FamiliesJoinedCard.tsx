'use client'
// The joined counter on `/club/invitations` (family invitations after the import spec phase 2: REQ-FI04, DD-FI06, J-FI02;
// #1847): above the pending list, the families of the caller's groups (or of `?groupId=`) by joined, invited, not
// invited yet and no e-mail (`GET /api/people/invitations/summary`), four numbers in a 2×2 grid at 375 px, and one row
// per group when there are several. Numbers are text, not buttons. Loading, empty and error with a retry; the empty
// state says that no participant is in the caller's groups yet, with one next step (#1900).
import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { ErrorMessage } from '@open-mercato/ui/backend/detail'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { Button } from '@open-mercato/ui/primitives/button'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { MemberSkeleton, StatusTag, useClubVocabularyT, type StatusTagStatus } from '@vereino/ui'
import { familiesJoinedTotals, type FamiliesJoinedRow } from '../../lib/families-joined'
import { counterEmptyReason, type CounterEmptyReason } from '../../lib/invitation-empty-reasons'

export const FAMILIES_SUMMARY_QUERY_KEY = 'people-invitations-summary'

/** The counter rows of the caller's reach, narrowed to `groupId`; a refusal is an error without a status (no toast). */
export function useFamiliesSummary(groupId: string | null) {
  const t = useT()
  return useQuery({
    queryKey: [FAMILIES_SUMMARY_QUERY_KEY, groupId],
    queryFn: async (): Promise<FamiliesJoinedRow[]> => {
      const query = new URLSearchParams({ pageSize: '100' })
      if (groupId) query.set('groupId', groupId)
      const call = await apiCall<{ items?: FamiliesJoinedRow[] }>(`/api/people/invitations/summary?${query.toString()}`)
      if (!call.ok) throw new Error(t('people.invitations.summary.error'))
      return call.result?.items ?? []
    },
    retry: false,
  })
}

const CELLS = [
  { key: 'joined', label: 'people.invitations.summary.joinedLabel', status: 'success' },
  { key: 'invited', label: 'people.invitations.summary.invitedLabel', status: 'warning' },
  { key: 'notInvited', label: 'people.invitations.summary.notInvitedLabel', status: 'neutral' },
  { key: 'noEmail', label: 'people.invitations.summary.noEmailLabel', status: 'error' },
] as const satisfies readonly { key: string; label: string; status: StatusTagStatus }[]

const EMPTY_TEXTS = {
  no_families: {
    title: 'people.invitations.summary.emptyReason.noFamilies',
    next: 'people.invitations.summary.emptyReason.noFamiliesNext',
  },
} as const satisfies Record<CounterEmptyReason, { title: string; next: string }>

export function FamiliesJoinedCard({ groupId }: { groupId: string | null }) {
  const t = useClubVocabularyT(useT(), apiCall)
  const query = useFamiliesSummary(groupId)

  if (query.isLoading) {
    return <MemberSkeleton shape="rows" count={1} label={t('people.invitations.summary.loading')} />
  }
  if (query.isError || !query.data) {
    return (
      <ErrorMessage
        label={t('people.invitations.summary.error')}
        action={
          <Button type="button" variant="outline" className="min-h-11" onClick={() => void query.refetch()}>
            {t('people.invitations.summary.retry')}
          </Button>
        }
      />
    )
  }
  const rows = query.data
  const totals = familiesJoinedTotals(rows)
  const emptyReason = counterEmptyReason(rows)
  return (
    <section
      className="bg-card flex flex-col gap-3 rounded-lg border p-4"
      aria-labelledby="families-joined-title"
      data-testid="club-invitations-summary"
    >
      <h2 id="families-joined-title" className="text-lg font-semibold">
        {t('people.invitations.summary.title')}
      </h2>
      {emptyReason ? (
        <div
          className="flex flex-col gap-1 text-sm"
          data-testid="club-invitations-summary-empty"
          data-reason={emptyReason}
        >
          <p className="font-medium">{t(EMPTY_TEXTS[emptyReason].title)}</p>
          <p className="text-muted-foreground">{t(EMPTY_TEXTS[emptyReason].next)}</p>
        </div>
      ) : (
        <>
          <p className="text-sm" data-testid="club-invitations-summary-joined-of">
            {t('people.invitations.summary.joinedOf', { joined: totals.joined, families: totals.families })}
          </p>
          <dl className="grid grid-cols-2 gap-3">
            {CELLS.map((cell) => (
              <div key={cell.key} className="flex flex-col gap-1" data-testid={`club-invitations-summary-${cell.key}`}>
                <dt>
                  <StatusTag status={cell.status}>{t(cell.label)}</StatusTag>
                </dt>
                <dd className="text-2xl font-semibold tabular-nums">{totals[cell.key]}</dd>
              </div>
            ))}
          </dl>
          {rows.length > 1 ? (
            <ul className="flex flex-col gap-1 border-t pt-3 text-sm" data-testid="club-invitations-summary-groups">
              {rows.map((row) => (
                <li key={row.groupId} className="flex flex-wrap justify-between gap-2">
                  <span className="break-words">{row.groupName}</span>
                  <span className="text-muted-foreground">
                    {t('people.invitations.summary.joinedOf', { joined: row.joined, families: row.families })}
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
        </>
      )}
    </section>
  )
}
