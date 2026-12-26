'use client'
// The phone layout of the bank statement queue (#1981; payments parity REQ-C04, B-29): below `md` one card per
// transfer instead of the table, so the treasurer sees the amount, the day, the sender, the title and the decision
// without scrolling sideways. The card draws its cells from the same column definitions the `DataTable` uses from
// `md`; its actions are full buttons (touch size) and carry `data-bank-row-actions` so a decision moves the focus to
// the next card exactly as it does to the next row.
import type * as React from 'react'
import { Button } from '@open-mercato/ui/primitives/button'
import type { BankAction } from '../../lib/bank-matching'
import type { TableColumns, Translate } from '../client-helpers'
import type { BankTransfer } from './bank-client'

type Column = TableColumns<BankTransfer>[number]

function renderCell(columns: TableColumns<BankTransfer>, id: string, row: BankTransfer): React.ReactNode {
  const column = columns.find((candidate: Column) => (candidate.id ?? accessorOf(candidate)) === id)
  if (!column) return null
  const cell = column.cell
  if (typeof cell === 'function')
    return cell({ row: { original: row } } as unknown as Parameters<typeof cell>[0]) as React.ReactNode
  // A column without a cell is a plain text field (the day).
  const key = accessorOf(column)
  const value: unknown = key ? row[key as keyof BankTransfer] : null
  return typeof value === 'string' || typeof value === 'number' ? value : null
}

function accessorOf(column: Column): string | undefined {
  const key = (column as { accessorKey?: unknown }).accessorKey
  return typeof key === 'string' ? key : undefined
}

function headerOf(columns: TableColumns<BankTransfer>, id: string): string | null {
  const column = columns.find((candidate: Column) => (candidate.id ?? accessorOf(candidate)) === id)
  return typeof column?.header === 'string' ? column.header : null
}

/** The details under the transfer, label and cell, in the table's order. */
const DETAILS = ['payer', 'allocation', 'reason'] as const

export function BankTransferCards({
  columns,
  rows,
  label,
  actionsOf,
  actionLabel,
  onAction,
  t,
}: {
  columns: TableColumns<BankTransfer>
  rows: BankTransfer[]
  label: string
  actionsOf: (row: BankTransfer) => BankAction[]
  actionLabel: (row: BankTransfer, action: BankAction) => string
  onAction: (row: BankTransfer, action: BankAction) => void
  t: Translate
}) {
  return (
    <ul className="flex flex-col gap-3" aria-label={label} data-testid="bank-transfer-cards">
      {rows.map((row) => {
        const actions = actionsOf(row)
        return (
          <li
            key={row.id}
            className="border-border bg-card flex min-w-0 flex-col gap-3 rounded-lg border p-4 break-words"
            data-testid="bank-transfer-card"
          >
            <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
              <div className="flex min-w-0 flex-col">
                <span className="text-base">{renderCell(columns, 'amount', row)}</span>
                <span className="text-muted-foreground text-xs">{renderCell(columns, 'bookedOn', row)}</span>
              </div>
              {renderCell(columns, 'status', row)}
            </div>
            <div className="min-w-0 text-sm">{renderCell(columns, 'transfer', row)}</div>
            <dl className="grid grid-cols-1 gap-2 text-sm">
              {DETAILS.map((id) => (
                <div key={id} className="flex min-w-0 flex-col gap-0.5">
                  <dt className="text-muted-foreground text-xs">{headerOf(columns, id)}</dt>
                  <dd className="min-w-0">{renderCell(columns, id, row)}</dd>
                </div>
              ))}
            </dl>
            {actions.length > 0 ? (
              <div
                className="flex flex-wrap gap-2"
                role="group"
                aria-label={t('payments.bank.cardActions')}
                data-bank-row-actions={row.id}
              >
                {actions.map((action) => (
                  <Button
                    key={action}
                    type="button"
                    className="min-h-11 flex-1"
                    variant={action === 'confirm' ? 'default' : action === 'undo' ? 'destructive' : 'outline'}
                    data-testid={`bank-action-${action}`}
                    onClick={() => {
                      onAction(row, action)
                    }}
                  >
                    {actionLabel(row, action)}
                  </Button>
                ))}
              </div>
            ) : null}
          </li>
        )
      })}
    </ul>
  )
}
