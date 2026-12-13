'use client'
// `/backend/payments/fees/[id]/course` — the treasurer's course overview (course fees spec REQ-CF07, *UI and
// Interaction Contracts* → Course overview; #1491): the course (name, sessions, term, price, instalments) with the
// totals charged, paid and outstanding, then one row per participant — joined (late joiners marked), charged, paid,
// outstanding and a status (left the group inside the term marked) — sortable by name, joined, outstanding and status
// and filtered by left / late join / outstanding. Empty: "No participants yet" with a link to the fee's "Issue course
// charges". The read checks the club's treasurer or administrator grant after the feature, so its 403 never reaches
// react-query's access toast (`nullWhenForbidden`) and the page says so instead. Phase 4 (#1492): each leaver's
// settlement with the treasurer's confirm, edit and waive (`CourseSettlements`), and what remains to refund.
import * as React from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { DataTable } from '@open-mercato/ui/backend/DataTable'
import { ErrorMessage, RecordNotFoundState } from '@open-mercato/ui/backend/detail'
import { readApiResultOrThrow } from '@open-mercato/ui/backend/utils/apiCall'
import { Button } from '@open-mercato/ui/primitives/button'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { useOrganizationScopeVersion } from '@open-mercato/shared/lib/frontend/useOrganizationScope'
import { OWN_FORBIDDEN_HEADERS, StatusTag, TableLoadError, nullWhenForbidden } from '@vereino/ui'
import {
  FEES_HREF,
  courseSessionsText,
  courseTermText,
  errorCode,
  formatMoney,
  type TableColumns,
  type Translate,
} from './client-helpers'
import { CourseSettlements, type CourseSettlement } from './CourseSettlements'

const PAGE_SIZE = 50
const SORTS = ['name', 'joinedOn', 'outstanding', 'status'] as const
const FILTERS = ['left', 'late', 'outstanding'] as const

type OverviewStatus = 'overdue' | 'open' | 'partially_paid' | 'paid'

export type CourseOverviewRow = {
  personId: string
  firstName: string | null
  lastName: string | null
  joinedOn: string | null
  lateJoiner: boolean
  leftOn: string | null
  chargeCount: number
  charged: number
  paid: number
  outstanding: number
  status: OverviewStatus
  /** The leave settlement (#1492); null without one. */
  leave: CourseSettlement | null
}

type CourseOverviewResponse = {
  items: CourseOverviewRow[]
  total: number
  totalPages: number
  summary: {
    feeName: string
    amount: number
    sessionCount: number | null
    startsOn: string
    endsOn: string | null
    instalmentCount: number | null
    participants: number
    charged: number
    paid: number
    outstanding: number
    lateJoiners: number
    left: number
    leaveRule: 'none' | 'unused_sessions'
    settlementsToReview: number
    refundOutstanding: number
  }
}

const STATUS_TONE: Record<OverviewStatus, 'success' | 'warning' | 'error' | 'neutral'> = {
  paid: 'success',
  partially_paid: 'warning',
  overdue: 'error',
  open: 'neutral',
}

function dayText(value: string | null, locale: string): string {
  if (!value) return '—'
  const date = new Date(`${value}T00:00:00Z`)
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(date)
}

function buildColumns(t: Translate, locale: string): TableColumns<CourseOverviewRow> {
  const money = (key: 'charged' | 'paid' | 'outstanding') => ({
    id: key,
    accessorKey: key,
    header: t(`payments.course.overview.columns.${key}`),
    enableSorting: key === 'outstanding',
    meta: { priority: key === 'outstanding' ? 1 : 2 },
    cell: ({ row }: { row: { original: CourseOverviewRow } }) => (
      <span className="tabular-nums">{formatMoney(row.original[key], locale)}</span>
    ),
  })
  return [
    {
      id: 'name',
      accessorKey: 'lastName',
      header: t('payments.course.overview.columns.participant'),
      enableSorting: true,
      meta: { priority: 1 },
      cell: ({ row }) => (
        <span className="font-medium" data-testid="course-overview-participant">
          {[row.original.firstName, row.original.lastName].filter(Boolean).join(' ') ||
            t('payments.course.overview.unknownPerson')}
        </span>
      ),
    },
    {
      id: 'joinedOn',
      accessorKey: 'joinedOn',
      header: t('payments.course.overview.columns.joined'),
      enableSorting: true,
      meta: { priority: 2 },
      cell: ({ row }) => (
        <span className="flex flex-wrap items-center gap-2">
          <span className="tabular-nums">{dayText(row.original.joinedOn, locale)}</span>
          {row.original.lateJoiner ? (
            <StatusTag status="info" data-testid="course-overview-late">
              {t('payments.course.overview.lateJoin')}
            </StatusTag>
          ) : null}
        </span>
      ),
    },
    money('charged'),
    money('paid'),
    money('outstanding'),
    {
      id: 'status',
      accessorKey: 'status',
      header: t('payments.course.overview.columns.status'),
      enableSorting: true,
      meta: { priority: 1 },
      cell: ({ row }) => (
        <span className="flex flex-wrap items-center gap-2">
          <StatusTag status={STATUS_TONE[row.original.status]} data-testid="course-overview-status">
            {t(`payments.course.overview.status.${row.original.status}`)}
          </StatusTag>
          {row.original.leftOn ? (
            <StatusTag status="closed" data-testid="course-overview-left">
              {t('payments.course.overview.left', { date: dayText(row.original.leftOn, locale) })}
            </StatusTag>
          ) : null}
          {row.original.leave?.status === 'proposed' ? (
            <StatusTag status="warning" data-testid="course-overview-settlement">
              {t('payments.course.overview.settlementToReview')}
            </StatusTag>
          ) : null}
        </span>
      ),
    },
  ]
}

function SummaryItem({ label, value, testId }: { label: string; value: string; testId: string }) {
  return (
    <div className="flex flex-col">
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="text-base font-semibold tabular-nums" data-testid={testId}>
        {value}
      </dd>
    </div>
  )
}

export function CourseOverview({ feeId }: { feeId: string }) {
  const t = useT()
  const locale = useLocale()
  const scopeVersion = useOrganizationScopeVersion()
  const [page, setPage] = React.useState(1)
  const [sorting, setSorting] = React.useState<Array<{ id: string; desc: boolean }>>([{ id: 'name', desc: false }])
  const [filter, setFilter] = React.useState('')
  const columns = React.useMemo(() => buildColumns(t, locale), [t, locale])
  const sort = sorting.at(0)
  const sortField = sort && (SORTS as readonly string[]).includes(sort.id) ? sort.id : 'name'
  const editHref = `${FEES_HREF}/${encodeURIComponent(feeId)}/edit`

  const query = useQuery({
    queryKey: ['payments-course-overview', feeId, page, sortField, sort?.desc ?? false, filter, scopeVersion],
    queryFn: () => {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(PAGE_SIZE),
        sortField,
        sortDir: sort?.desc ? 'desc' : 'asc',
        filter: filter || 'all',
      })
      return nullWhenForbidden(() =>
        readApiResultOrThrow<CourseOverviewResponse>(
          `/api/payments/fees/${encodeURIComponent(feeId)}/course-overview?${params.toString()}`,
          { headers: OWN_FORBIDDEN_HEADERS },
        ),
      )
    },
    // A 404 or 422 is the answer, not a hiccup.
    retry: false,
  })

  const code = query.error ? errorCode(query.error) : null
  const status = (query.error as { status?: number } | null)?.status
  if (status === 404) {
    return (
      <RecordNotFoundState
        label={t('payments.fees.errors.notFound')}
        backHref={FEES_HREF}
        backLabel={t('payments.fees.actions.back')}
      />
    )
  }
  if (code === 'course_fee_not_course') return <ErrorMessage label={t('payments.errors.course_fee_not_course')} />
  if (query.isSuccess && query.data === null) {
    return (
      <p className="text-muted-foreground text-sm" data-testid="course-overview-forbidden">
        {t('payments.course.overview.forbidden')}
      </p>
    )
  }

  const data = query.data ?? null
  const summary = data?.summary ?? null
  const course = summary
    ? [
        summary.sessionCount !== null ? courseSessionsText(t, summary.sessionCount, locale) : null,
        summary.endsOn ? courseTermText(summary.startsOn, summary.endsOn, locale) : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : ''
  const price = summary
    ? [
        formatMoney(summary.amount, locale),
        summary.instalmentCount
          ? t('payments.course.overview.instalments', { count: summary.instalmentCount })
          : t('payments.course.overview.single'),
      ].join(' · ')
    : ''

  return (
    <div className="flex flex-col gap-4" data-testid="course-overview">
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold" data-testid="course-overview-title">
          {summary?.feeName ?? t('payments.course.overview.title')}
        </h1>
        {summary ? (
          <p className="text-muted-foreground text-sm" data-testid="course-overview-course">
            {course} · {price}
          </p>
        ) : null}
        <div>
          <Link className="text-primary text-sm underline underline-offset-4" href={editHref}>
            {t('payments.course.overview.editFee')}
          </Link>
        </div>
      </header>
      {summary ? (
        <dl
          className="grid grid-cols-2 gap-3 rounded-lg border p-4 sm:grid-cols-4"
          data-testid="course-overview-summary"
        >
          <SummaryItem
            label={t('payments.course.overview.summary.participants')}
            value={String(summary.participants)}
            testId="course-overview-participants"
          />
          <SummaryItem
            label={t('payments.course.overview.columns.charged')}
            value={formatMoney(summary.charged, locale)}
            testId="course-overview-charged"
          />
          <SummaryItem
            label={t('payments.course.overview.columns.paid')}
            value={formatMoney(summary.paid, locale)}
            testId="course-overview-paid"
          />
          <SummaryItem
            label={t('payments.course.overview.columns.outstanding')}
            value={formatMoney(summary.outstanding, locale)}
            testId="course-overview-outstanding"
          />
          {summary.refundOutstanding > 0 ? (
            <SummaryItem
              label={t('payments.course.overview.summary.toRefund')}
              value={formatMoney(summary.refundOutstanding, locale)}
              testId="course-overview-to-refund"
            />
          ) : null}
        </dl>
      ) : null}
      {summary ? (
        <CourseSettlements
          leaveRule={summary.leaveRule}
          participants={(data?.items ?? []).flatMap((row) =>
            row.leave
              ? [
                  {
                    personId: row.personId,
                    name:
                      [row.firstName, row.lastName].filter(Boolean).join(' ') ||
                      t('payments.course.overview.unknownPerson'),
                    leave: row.leave,
                  },
                ]
              : [],
          )}
          onChanged={async () => {
            await query.refetch()
          }}
        />
      ) : null}
      <DataTable<CourseOverviewRow>
        title={t('payments.course.overview.participants')}
        titleHeadingLevel={2}
        columns={columns}
        data={data?.items ?? []}
        isLoading={query.isLoading}
        sortable
        manualSorting
        sorting={sorting}
        onSortingChange={(next: Array<{ id: string; desc: boolean }>) => {
          setSorting(next.length ? next : [{ id: 'name', desc: false }])
          setPage(1)
        }}
        filters={[
          {
            id: 'show',
            label: t('payments.course.overview.filter'),
            type: 'select',
            options: FILTERS.map((value) => ({ value, label: t(`payments.course.overview.filters.${value}`) })),
          },
        ]}
        filterValues={{ show: filter }}
        onFiltersApply={(values: Record<string, unknown>) => {
          const next = typeof values.show === 'string' ? values.show : ''
          setFilter((FILTERS as readonly string[]).includes(next) ? next : '')
          setPage(1)
        }}
        onFiltersClear={() => {
          setFilter('')
          setPage(1)
        }}
        error={
          query.error ? (
            <TableLoadError
              message={t('payments.course.overview.errors.load')}
              retryLabel={t('payments.common.retry')}
              onRetry={() => void query.refetch()}
            />
          ) : null
        }
        emptyState={
          filter ? (
            <p className="text-muted-foreground text-sm">{t('payments.course.overview.emptyFiltered')}</p>
          ) : (
            <div className="flex flex-col items-start gap-2" data-testid="course-overview-empty">
              <p className="text-muted-foreground text-sm">{t('payments.course.overview.empty')}</p>
              <Button asChild variant="outline">
                <Link href={editHref}>{t('payments.course.overview.issue')}</Link>
              </Button>
            </div>
          )
        }
        pagination={{
          page,
          pageSize: PAGE_SIZE,
          total: data?.total ?? 0,
          totalPages: data?.totalPages ?? 0,
          onPageChange: (next: number) => {
            setPage(next)
          },
        }}
      />
    </div>
  )
}
