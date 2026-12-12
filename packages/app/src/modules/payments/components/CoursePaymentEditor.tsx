'use client'
// The payment of a course fee in the fee form (course fees spec REQ-CF01, REQ-CF08, *UI architecture* → Instalment
// editor; #1489, #1491): "One payment" with its due date (empty: the day before the term), or "In instalments" — 2–12
// rows of a due date and an amount that add up to the price. "Split into instalments" adds two rows; the rows stack
// at 375 px, every button has a label, and the sum shows live under the rows (the form's error summary lists a sum
// that does not match on save).
import * as React from 'react'
import { Button } from '@open-mercato/ui/primitives/button'
import { Input } from '@open-mercato/ui/primitives/input'
import { Label } from '@open-mercato/ui/primitives/label'
import { MAX_COURSE_INSTALMENTS, MIN_COURSE_INSTALMENTS } from '../lib/payments-rules'
import { formatMoney, fromGrosz, toGrosz, type Translate } from './client-helpers'

export type InstalmentRow = { key: string; dueOn: string; amount: string }

/** The value of the form's `coursePayment` field. */
export type CoursePaymentValue = { mode: 'single' | 'instalments'; dueOn: string; rows: InstalmentRow[] }

let rowSeq = 0
function newRow(dueOn = '', amount = ''): InstalmentRow {
  rowSeq += 1
  return { key: `instalment-${String(rowSeq)}`, dueOn, amount }
}

/** The editor's value for a stored fee: its instalments, or its single due date. */
export function coursePaymentOf(fee: {
  dueOn?: string | null
  instalments?: Array<{ dueOn: string; amount: number }> | null
}): CoursePaymentValue {
  if (fee.instalments?.length) {
    return {
      mode: 'instalments',
      dueOn: '',
      rows: fee.instalments.map((part) => newRow(part.dueOn, fromGrosz(part.amount))),
    }
  }
  return { mode: 'single', dueOn: fee.dueOn ?? '', rows: [] }
}

export function isCoursePaymentValue(value: unknown): value is CoursePaymentValue {
  return Boolean(value) && typeof value === 'object' && Array.isArray((value as CoursePaymentValue).rows)
}

/** The instalments of the request body, or null for one payment; amounts in grosz (an unreadable amount is NaN). */
export function instalmentsPayload(value: CoursePaymentValue): Array<{ dueOn: string; amount: number }> | null {
  if (value.mode !== 'instalments') return null
  return value.rows.map((row) => ({ dueOn: row.dueOn, amount: toGrosz(row.amount) ?? Number.NaN }))
}

export function CoursePaymentEditor({
  value,
  setValue,
  price,
  error,
  t,
  locale,
}: {
  value: CoursePaymentValue
  setValue: (value: CoursePaymentValue) => void
  /** The fee's price as typed (PLN), for the split and the running sum. */
  price: unknown
  error?: string
  t: Translate
  locale: string
}) {
  const baseId = React.useId()
  const sumId = `${baseId}-sum`
  const errorId = `${baseId}-error`
  const priceGrosz = typeof price === 'string' ? toGrosz(price) : null
  const total = value.rows.reduce((sum, row) => sum + (toGrosz(row.amount) ?? 0), 0)

  const update = (key: string, patch: Partial<InstalmentRow>) => {
    setValue({ ...value, rows: value.rows.map((row) => (row.key === key ? { ...row, ...patch } : row)) })
  }

  const split = () => {
    const half = priceGrosz !== null && priceGrosz > 0 ? Math.floor(priceGrosz / 2) : null
    const rows =
      half !== null
        ? [newRow('', fromGrosz(half)), newRow('', fromGrosz((priceGrosz as number) - half))]
        : [newRow(), newRow()]
    setValue({ mode: 'instalments', dueOn: value.dueOn, rows })
  }

  return (
    <div
      className="flex flex-col gap-3"
      role="group"
      aria-labelledby={`${baseId}-legend`}
      aria-describedby={error ? errorId : undefined}
      data-testid="course-payment"
    >
      <p id={`${baseId}-legend`} className="text-sm font-medium">
        {value.mode === 'single' ? t('payments.course.payment.single') : t('payments.course.payment.instalments')}
      </p>
      {value.mode === 'single' ? (
        <>
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${baseId}-due`}>{t('payments.fees.fields.dueOn')}</Label>
            <Input
              id={`${baseId}-due`}
              type="date"
              value={value.dueOn}
              onChange={(event) => {
                setValue({ ...value, dueOn: event.target.value })
              }}
              data-testid="course-payment-due-on"
            />
            <p className="text-muted-foreground text-xs">{t('payments.fees.fields.dueOn.help')}</p>
          </div>
          <div>
            <Button type="button" variant="outline" onClick={split} data-testid="course-instalments-split">
              {t('payments.course.payment.split')}
            </Button>
          </div>
        </>
      ) : (
        <>
          <ol className="flex flex-col gap-3" data-testid="course-instalments">
            {value.rows.map((row, index) => {
              const number = index + 1
              return (
                <li
                  key={row.key}
                  className="flex flex-col gap-2 rounded-md border p-3 sm:flex-row sm:items-end"
                  data-testid="course-instalment-row"
                >
                  <div className="flex flex-1 flex-col gap-1">
                    <Label htmlFor={`${baseId}-${row.key}-due`}>
                      {t('payments.course.payment.rowDueOn', { index: number })}
                    </Label>
                    <Input
                      id={`${baseId}-${row.key}-due`}
                      type="date"
                      required
                      aria-required="true"
                      value={row.dueOn}
                      onChange={(event) => {
                        update(row.key, { dueOn: event.target.value })
                      }}
                      data-testid="course-instalment-due-on"
                    />
                  </div>
                  <div className="flex flex-1 flex-col gap-1">
                    <Label htmlFor={`${baseId}-${row.key}-amount`}>
                      {t('payments.course.payment.rowAmount', { index: number })}
                    </Label>
                    <Input
                      id={`${baseId}-${row.key}-amount`}
                      inputMode="decimal"
                      required
                      aria-required="true"
                      value={row.amount}
                      onChange={(event) => {
                        update(row.key, { amount: event.target.value })
                      }}
                      data-testid="course-instalment-amount"
                    />
                  </div>
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={value.rows.length <= MIN_COURSE_INSTALMENTS}
                    aria-label={t('payments.course.payment.remove', { index: number })}
                    onClick={() => {
                      setValue({ ...value, rows: value.rows.filter((other) => other.key !== row.key) })
                    }}
                    data-testid="course-instalment-remove"
                  >
                    {t('payments.course.payment.removeShort')}
                  </Button>
                </li>
              )
            })}
          </ol>
          <p id={sumId} className="text-sm" aria-live="polite" data-testid="course-instalments-sum">
            {t('payments.course.payment.sum', {
              total: formatMoney(total, locale),
              price: priceGrosz !== null ? formatMoney(priceGrosz, locale) : '—',
            })}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={value.rows.length >= MAX_COURSE_INSTALMENTS}
              onClick={() => {
                setValue({ ...value, rows: [...value.rows, newRow()] })
              }}
              data-testid="course-instalment-add"
            >
              {t('payments.course.payment.add', { max: MAX_COURSE_INSTALMENTS })}
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setValue({ mode: 'single', dueOn: value.dueOn, rows: [] })
              }}
              data-testid="course-instalments-single"
            >
              {t('payments.course.payment.backToSingle')}
            </Button>
          </div>
        </>
      )}
      {error ? (
        <p id={errorId} className="text-destructive text-sm" role="alert" data-testid="course-payment-error">
          {error}
        </p>
      ) : null}
    </div>
  )
}
