'use client'
// The phone layout of a `facilities` staff list (#1309; season rentals spec, the series list and billing list rows of
// *UI and Interaction Contracts*: "cards on a phone, table from `md`"): below `md` one card per row, drawn from the
// same column definitions the `DataTable` uses from `md`, so a column added to the table also shows on the card and
// nothing scrolls sideways. The first column is the card's heading (a link when `href` is given); every further column
// is a label (its header) and its cell. Cells read only `row.original`, which is all a card hands them.
import type * as React from 'react'
import Link from 'next/link'
import type { TableColumns } from './facilities-client'

type Column<T extends object> = TableColumns<T>[number]

function renderCell<T extends object>(column: Column<T>, row: T): React.ReactNode {
  const cell = column.cell
  if (typeof cell === 'function')
    return cell({ row: { original: row } } as unknown as Parameters<typeof cell>[0]) as React.ReactNode
  return cell ?? null
}

function columnKey<T extends object>(column: Column<T>, index: number): string {
  return column.id ?? String(index)
}

export function PhoneCards<T extends object>({
  columns,
  rows,
  rowKey,
  href,
  testId,
  label,
}: {
  columns: TableColumns<T>
  rows: T[]
  rowKey: (row: T) => string
  href?: (row: T) => string
  /** Test id of each card; the list itself gets `${testId}s`. */
  testId: string
  /** Accessible name of the list. */
  label?: string
}) {
  if (columns.length === 0) return null
  const [heading, ...details] = columns
  return (
    <ul className="flex flex-col gap-3 md:hidden" aria-label={label} data-testid={`${testId}s`}>
      {rows.map((row) => {
        const title = renderCell(heading, row)
        const target = href?.(row)
        return (
          <li
            key={rowKey(row)}
            className="border-border bg-card flex min-w-0 flex-col gap-3 rounded-lg border p-4 break-words"
            data-testid={testId}
          >
            <div className="min-w-0 text-base">
              {target ? (
                <Link href={target} className="block min-h-11 underline-offset-4 hover:underline">
                  {title}
                </Link>
              ) : (
                title
              )}
            </div>
            {details.length > 0 ? (
              <dl className="grid grid-cols-1 gap-2 text-sm">
                {details.map((column, index) => (
                  <div key={columnKey(column, index + 1)} className="flex min-w-0 flex-col gap-0.5">
                    <dt className="text-muted-foreground text-xs">
                      {typeof column.header === 'string' ? column.header : null}
                    </dt>
                    <dd className="min-w-0">{renderCell(column, row)}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
          </li>
        )
      })}
    </ul>
  )
}
