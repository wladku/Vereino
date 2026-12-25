'use client'
// `/backend/payments/bank` — B-29 "Bank statement" (UX concept README B-29; payments spec REQ-030, TEST-042; issue
// #113): import a statement, then work the queue by perspective — To confirm (the default), Unmatched, Recorded,
// Skipped and All, each with its count. Each transfer shows the day, the amount, the sender and title, the payer with
// their code, the charges it pays (oldest first) and why it was matched; its actions are Confirm, Change or Assign,
// Skip, Restore (a skipped one) and Undo (a recorded one). "Accept cash" in the head opens the shared cash dialog
// (payments parity DD-C03, #292). Payments parity REQ-C04 (#294): the actions are buttons in the row and a decision
// moves the focus to the next row; a transfer recorded automatically says so; the import history is a table whose
// imports with nothing booked can be deleted (`BankImportHistory`). Below `md` the queue is one card per transfer with
// its decision buttons (`BankTransferCards`, #1981) instead of the table: only one of the two layouts is mounted, so
// the test ids of a transfer's cells and actions stay unique on the page.
import * as React from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { DataTable } from '@open-mercato/ui/backend/DataTable'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { useConfirmDialog } from '@open-mercato/ui/backend/confirm-dialog'
import { surfaceRecordConflict } from '@open-mercato/ui/backend/conflicts'
import { Button } from '@open-mercato/ui/primitives/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@open-mercato/ui/primitives/tabs'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { TableLoadError, mediaQueryStore, type MediaQueryWindow } from '@vereino/ui'
import {
  BANK_PERSPECTIVES,
  DEFAULT_BANK_PERSPECTIVE,
  actionsFor,
  type BankAction,
  type BankPerspective,
} from '../../lib/bank-matching'
import { AcceptCashButton } from '../AcceptCashButton'
import { errorMessage, formatMoney, personName, type TableColumns, type Translate } from '../client-helpers'
import { BankAssignDialog, BankSkipDialog } from './BankDecisionDialogs'
import { BankImportHistory } from './BankImportHistory'
import { BankImportPanel } from './BankImportPanel'
import { BankTransferCards } from './BankTransferCards'
import { BANK_PAGE_SIZE, BANK_QUERY_KEY, decide, useBankTransfers, type BankTransfer } from './bank-client'
import { StatusTag } from '@vereino/ui'

/** The table from `md` (768 px), the cards below it. */
const WIDE_QUERY = '(min-width: 768px)'

const browserWindow = (): MediaQueryWindow | undefined =>
  typeof window === 'undefined' || typeof window.matchMedia !== 'function' ? undefined : window

/** Whether the table fits; the server and the first client render assume it does, a phone switches right after. */
function useWideScreen(): boolean {
  const store = React.useMemo(() => mediaQueryStore(WIDE_QUERY, browserWindow()), [])
  return React.useSyncExternalStore(store.subscribe, store.getSnapshot, () => true)
}

const STATUS_VARIANTS: Record<BankTransfer['status'], 'success' | 'warning' | 'info' | 'neutral'> = {
  booked: 'success',
  suggested: 'warning',
  unmatched: 'info',
  ignored: 'neutral',
}

/** The status label: a transfer recorded without confirmation reads "recorded automatically". */
function statusText(row: BankTransfer, t: Translate): string {
  return row.status === 'booked' && row.autoBooked
    ? t('payments.bank.status.autoBooked')
    : t(`payments.bank.status.${row.status}`)
}

function actionLabel(row: BankTransfer, action: BankAction, t: Translate): string {
  return t(
    action === 'assign' && row.payerPersonId ? 'payments.bank.actions.change' : `payments.bank.actions.${action}`,
  )
}

/** The first action button of the row or card `id` takes the focus. */
function focusRow(id: string) {
  const host = document.querySelector<HTMLElement>(`[data-bank-row-actions="${CSS.escape(id)}"]`)
  const target = [...(host?.querySelectorAll<HTMLElement>('button') ?? [])].find(
    (button) => button.offsetParent !== null,
  )
  target?.focus()
}

function reasonText(row: BankTransfer, t: Translate): string {
  if (row.status === 'ignored' && row.skipReason) {
    const reason = t(`payments.bank.skipReasons.${row.skipReason}`)
    return row.skipNote ? `${reason}: ${row.skipNote}` : reason
  }
  return t(`payments.bank.reasons.${row.matchReason}`)
}

function buildColumns(t: Translate, locale: string): TableColumns<BankTransfer> {
  const dash = <span className="text-muted-foreground">—</span>
  return [
    {
      accessorKey: 'bookedOn',
      header: t('payments.bank.columns.date'),
      enableSorting: false,
      meta: { priority: 2 },
    },
    {
      accessorKey: 'amount',
      header: t('payments.bank.columns.amount'),
      enableSorting: false,
      meta: { priority: 1 },
      cell: ({ row }) => <span className="font-medium">{formatMoney(row.original.amount, locale)}</span>,
    },
    {
      id: 'transfer',
      header: t('payments.bank.columns.transfer'),
      enableSorting: false,
      meta: { priority: 1 },
      cell: ({ row }) => (
        <span className="flex flex-col">
          <span>{row.original.counterpartyName || dash}</span>
          <span className="text-muted-foreground text-xs" data-testid="bank-transfer-title">
            {row.original.title}
          </span>
        </span>
      ),
    },
    {
      id: 'payer',
      header: t('payments.bank.columns.payer'),
      enableSorting: false,
      meta: { priority: 2 },
      cell: ({ row }) =>
        row.original.payer ? (
          <span className="flex flex-col" data-testid="bank-transfer-payer">
            <span>{personName(row.original.payer)}</span>
            {row.original.payerCode ? (
              <span className="text-muted-foreground font-mono text-xs">{row.original.payerCode}</span>
            ) : null}
          </span>
        ) : (
          dash
        ),
    },
    {
      id: 'allocation',
      header: t('payments.bank.columns.allocation'),
      enableSorting: false,
      meta: { priority: 3 },
      cell: ({ row }) =>
        row.original.allocation.length === 0 ? (
          dash
        ) : (
          <ul className="flex flex-col text-xs">
            {row.original.allocation.map((line) => (
              <li key={line.chargeId}>
                {line.description ?? t('payments.bank.chargeUnknown')} — {formatMoney(line.amount, locale)}
              </li>
            ))}
            {row.original.unallocated > 0 ? (
              <li className="text-status-warning-text">
                {t('payments.bank.unallocated', { amount: formatMoney(row.original.unallocated, locale) })}
              </li>
            ) : null}
          </ul>
        ),
    },
    {
      id: 'reason',
      header: t('payments.bank.columns.reason'),
      enableSorting: false,
      meta: { priority: 3 },
      cell: ({ row }) => (
        <span className="text-sm" data-testid="bank-transfer-reason">
          {reasonText(row.original, t)}
        </span>
      ),
    },
    {
      accessorKey: 'status',
      header: t('payments.bank.columns.status'),
      enableSorting: false,
      meta: { priority: 2 },
      cell: ({ row }) => (
        <span
          data-testid={`bank-status-${row.original.status}`}
          data-auto-booked={row.original.status === 'booked' && row.original.autoBooked ? 'true' : undefined}
        >
          <StatusTag status={STATUS_VARIANTS[row.original.status]}>{statusText(row.original, t)}</StatusTag>
        </span>
      ),
    },
  ]
}

export function BankStatementPage() {
  const t = useT()
  const locale = useLocale()
  const queryClient = useQueryClient()
  const { confirm, ConfirmDialogElement } = useConfirmDialog()
  const [perspective, setPerspective] = React.useState<BankPerspective>(DEFAULT_BANK_PERSPECTIVE)
  const [page, setPage] = React.useState(1)
  const [assigning, setAssigning] = React.useState<BankTransfer | null>(null)
  const [skipping, setSkipping] = React.useState<BankTransfer | null>(null)
  const transfers = useBankTransfers(perspective, page)
  const columns = React.useMemo(() => buildColumns(t, locale), [t, locale])
  const counts = transfers.data?.counts
  const wide = useWideScreen()
  const rows = transfers.data?.items ?? []
  const totalPages = transfers.data?.totalPages ?? 0

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: [BANK_QUERY_KEY] })
    await queryClient.invalidateQueries({ queryKey: ['payments-charges'] })
  }

  /** After a decision on `row`: refresh, then focus the row that followed it (or the one before the last). */
  const afterDecision = async (row: BankTransfer) => {
    const items = transfers.data?.items ?? []
    const index = items.findIndex((item) => item.id === row.id)
    const nextIndex = index < 0 ? -1 : index + 1 < items.length ? index + 1 : index - 1
    await refresh()
    if (nextIndex >= 0) {
      const nextId = items[nextIndex].id
      window.requestAnimationFrame(() => {
        focusRow(nextId)
      })
    }
  }

  const act = async (row: BankTransfer, action: BankAction) => {
    if (action === 'assign') {
      setAssigning(row)
      return
    }
    if (action === 'ignore') {
      setSkipping(row)
      return
    }
    if (action === 'undo') {
      const confirmed = await confirm({
        title: t('payments.bank.undo.title'),
        text: t('payments.bank.undo.help'),
        variant: 'destructive',
      })
      if (!confirmed) return
    }
    try {
      await decide(row, action, null, t('payments.bank.errors.decide'))
      flash(t(`payments.bank.flash.${action}`), 'success')
      await afterDecision(row)
    } catch (error: unknown) {
      if (!surfaceRecordConflict(error, t, { onRefresh: () => void refresh() })) {
        flash(errorMessage(error, t('payments.bank.errors.decide')), 'error')
      }
    }
  }

  const loadError = transfers.error ? (
    <TableLoadError
      message={t('payments.bank.errors.load')}
      retryLabel={t('payments.common.retry')}
      onRetry={() => void transfers.refetch()}
    />
  ) : null
  const emptyState = (
    <p className="text-muted-foreground text-sm" data-testid="bank-empty">
      {t(`payments.bank.empty.${perspective}`)}
    </p>
  )

  return (
    <div className="flex flex-col gap-6">
      <BankImportPanel
        onImported={() => {
          setPerspective(DEFAULT_BANK_PERSPECTIVE)
          setPage(1)
        }}
      />
      <Tabs
        value={perspective}
        variant="underline"
        onValueChange={(value: string) => {
          setPerspective(value as BankPerspective)
          setPage(1)
        }}
      >
        <div className="overflow-x-auto">
          <TabsList aria-label={t('payments.bank.perspectives.label')}>
            {BANK_PERSPECTIVES.map((value) => (
              <TabsTrigger key={value} value={value}>
                {t(`payments.bank.perspectives.${value}`)}
                {counts ? <span className="text-muted-foreground ml-1 text-xs">({counts[value]})</span> : null}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        <TabsContent value={perspective} className="pt-2">
          {wide ? (
            <DataTable<BankTransfer>
              title={t('payments.bank.title')}
              titleHeadingLevel={1}
              entityId="payments:bank_transaction"
              extensionTableId="payments.bank_transactions"
              actions={<AcceptCashButton origin="bank" onDone={refresh} />}
              columns={columns}
              data={rows}
              isLoading={transfers.isLoading}
              error={loadError}
              emptyState={emptyState}
              rowActions={(row: BankTransfer) => {
                const actions = actionsFor(row.status, row.payerPersonId !== null)
                if (actions.length === 0) return null
                return (
                  <span className="flex flex-wrap justify-end gap-1" data-bank-row-actions={row.id}>
                    {actions.map((action) => (
                      <Button
                        key={action}
                        type="button"
                        size="sm"
                        variant={action === 'confirm' ? 'default' : action === 'undo' ? 'destructive' : 'outline'}
                        data-testid={`bank-action-${action}`}
                        onClick={() => {
                          void act(row, action)
                        }}
                      >
                        {actionLabel(row, action, t)}
                      </Button>
                    ))}
                  </span>
                )
              }}
              pagination={{
                page,
                pageSize: BANK_PAGE_SIZE,
                total: transfers.data?.total ?? 0,
                totalPages,
                onPageChange: setPage,
              }}
            />
          ) : (
            <section className="flex flex-col gap-4" data-testid="bank-phone" aria-busy={transfers.isLoading}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h1 className="text-xl font-semibold">{t('payments.bank.title')}</h1>
                <AcceptCashButton origin="bank" onDone={refresh} />
              </div>
              {loadError}
              {transfers.isLoading ? (
                <p className="text-muted-foreground text-sm">{t('payments.bank.loading')}</p>
              ) : null}
              {transfers.data && !transfers.error ? (
                rows.length === 0 ? (
                  emptyState
                ) : (
                  <BankTransferCards
                    columns={columns}
                    rows={rows}
                    label={t('payments.bank.title')}
                    actionsOf={(row) => actionsFor(row.status, row.payerPersonId !== null)}
                    actionLabel={(row, action) => actionLabel(row, action, t)}
                    onAction={(row, action) => {
                      void act(row, action)
                    }}
                    t={t}
                  />
                )
              ) : null}
              {totalPages > 1 ? (
                <nav className="flex items-center justify-between gap-2" aria-label={t('payments.bank.pages.label')}>
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11"
                    disabled={page <= 1}
                    onClick={() => {
                      setPage(page - 1)
                    }}
                  >
                    {t('payments.bank.pages.previous')}
                  </Button>
                  <span className="text-sm tabular-nums" aria-live="polite">
                    {t('payments.bank.pages.of', { page: String(page), pages: String(totalPages) })}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11"
                    disabled={page >= totalPages}
                    onClick={() => {
                      setPage(page + 1)
                    }}
                  >
                    {t('payments.bank.pages.next')}
                  </Button>
                </nav>
              ) : null}
            </section>
          )}
        </TabsContent>
      </Tabs>
      <BankImportHistory onDeleted={refresh} />
      <BankAssignDialog
        transfer={assigning}
        onClose={() => {
          setAssigning(null)
        }}
        onDone={() => (assigning ? afterDecision(assigning) : refresh())}
      />
      <BankSkipDialog
        transfer={skipping}
        onClose={() => {
          setSkipping(null)
        }}
        onDone={() => (skipping ? afterDecision(skipping) : refresh())}
      />
      {ConfirmDialogElement}
    </div>
  )
}
