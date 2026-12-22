'use client'
// The view of "Families joined" (family invitations after the import spec phase 2: REQ-FI04, DD-FI06; #1847): the
// club's totals and one row per group — "n of m joined" and the invited / not invited / no e-mail counts as status
// tags — each linking to `/backend/people/invitations?groupId=…`, with its own loading, empty and error states.
import * as React from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import type { DashboardWidgetComponentProps } from '@open-mercato/shared/modules/dashboard/widgets'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { AccessDeniedMessage, ErrorMessage, LoadingMessage } from '@open-mercato/ui/backend/detail'
import { apiCall, readApiResultOrThrow } from '@open-mercato/ui/backend/utils/apiCall'
import { Button } from '@open-mercato/ui/primitives/button'
import { OWN_FORBIDDEN_STATE } from '../../../components/client-helpers'
import { familiesJoinedTotals, type FamiliesJoinedRow } from '../../../lib/families-joined'
// Keep `@vereino/ui` after `client-helpers` (#940, lesson `app-typecheck-duplicate-react-types-depend-on-load-order`).
import { nullWhenForbidden, StatusTag, useClubVocabularyT } from '@vereino/ui'

type SummaryPage = { items: FamiliesJoinedRow[]; total: number }

const BULK_PAGE = '/backend/people/invitations'

const FamiliesJoinedWidget: React.FC<DashboardWidgetComponentProps<Record<string, never>>> = ({
  mode,
  refreshToken,
  onRefreshStateChange,
}) => {
  const t = useClubVocabularyT(useT(), apiCall)
  const query = useQuery({
    queryKey: ['people', 'dashboard', 'familiesJoined', refreshToken],
    queryFn: () =>
      nullWhenForbidden(() =>
        readApiResultOrThrow<SummaryPage>('/api/people/invitations/summary?pageSize=100', OWN_FORBIDDEN_STATE),
      ),
    enabled: mode === 'view',
    retry: false,
  })
  const fetching = query.isFetching

  React.useEffect(() => {
    onRefreshStateChange?.(fetching)
  }, [fetching, onRefreshStateChange])

  if (mode === 'settings') {
    return <p className="text-muted-foreground text-sm">{t('people.dashboard.widgets.familiesJoined.noSettings')}</p>
  }
  if (query.isError && !query.isFetching) {
    return (
      <ErrorMessage
        label={t('people.dashboard.widgets.familiesJoined.error')}
        action={
          <Button type="button" variant="outline" size="sm" onClick={() => void query.refetch()}>
            {t('people.dashboard.widgets.familiesJoined.retry')}
          </Button>
        }
      />
    )
  }
  if (query.isFetching || query.data === undefined) {
    return <LoadingMessage label={t('people.dashboard.widgets.familiesJoined.loading')} />
  }
  if (query.data === null) {
    return (
      <div data-testid="families-joined-widget-forbidden">
        <AccessDeniedMessage label={t('people.dashboard.widgets.familiesJoined.forbidden')} />
      </div>
    )
  }

  const rows = query.data.items
  const totals = familiesJoinedTotals(rows)
  return (
    <div className="space-y-3" data-testid="families-joined-widget">
      <p className="text-2xl font-semibold" data-testid="families-joined-total">
        {t('people.invitations.summary.joinedOf', { joined: totals.joined, families: totals.families })}
      </p>
      {rows.length === 0 ? (
        <p className="bg-muted/50 text-muted-foreground rounded-md border px-3 py-4 text-center text-sm">
          {t('people.dashboard.widgets.familiesJoined.empty')}
        </p>
      ) : (
        <ul className="space-y-1">
          {rows.map((row) => (
            <li key={row.groupId}>
              <Link
                href={`${BULK_PAGE}?groupId=${encodeURIComponent(row.groupId)}`}
                className="hover:bg-muted block rounded-md px-2 py-1.5 text-sm"
                data-testid="families-joined-row"
                data-group-id={row.groupId}
              >
                <span className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="text-primary font-medium underline-offset-4 hover:underline">
                    {row.groupName}
                    {row.sectionName ? (
                      <span className="text-muted-foreground font-normal"> · {row.sectionName}</span>
                    ) : null}
                  </span>
                  <span data-testid="families-joined-row-joined">
                    {t('people.invitations.summary.joinedOf', { joined: row.joined, families: row.families })}
                  </span>
                </span>
                <span className="mt-1 flex flex-wrap gap-1">
                  <StatusTag status="warning">
                    {t('people.invitations.summary.invited', { count: row.invited })}
                  </StatusTag>
                  <StatusTag status="neutral">
                    {t('people.invitations.summary.notInvited', { count: row.notInvited })}
                  </StatusTag>
                  <StatusTag status="error">
                    {t('people.invitations.summary.noEmail', { count: row.noEmail })}
                  </StatusTag>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export default FamiliesJoinedWidget
