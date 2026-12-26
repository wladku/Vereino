'use client'
// The payment of a course fee in the fee form (course fees spec REQ-CF01, REQ-CF08, *UI architecture* → Instalment
// editor; #1489, #1491): "One payment" with its due date (empty: the day before the term), or "In instalments" — 2–12
// rows of a due date and an amount that add up to the price. "Split into instalments" adds two rows; the rows stack
// at 375 px, every button has a label, and the sum shows live under the rows. A refused save (the form's own check or
// the server's 422 `course_instalments_invalid`; #1512, required-field rule #1331) lists each problem in an
// `ErrorSummary` above the rows and shows it at the instalment that has it (the sum and the count at the list), marks
// that input and moves the focus to the first problem; each mark clears as soon as its instalment is fixed.
import * as React from 'react'
import { Button } from '@open-mercato/ui/primitives/button'
import { Input } from '@open-mercato/ui/primitives/input'
import { Label } from '@open-mercato/ui/primitives/label'
import {
  ErrorSummary,
  FIELD_GROUP_ATTRIBUTE,
  FieldErrorMessage,
  fieldProblemProps,
  focusFirstProblem,
  type FieldProblem,
} from '@vereino/ui'
import { courseInstalmentFindings, type InstalmentFinding } from '../lib/course-instalment-findings'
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

/** The problems of the typed instalments (#1512): `price` as typed (PLN), `termEnd` the course's last day or empty. */
export function coursePaymentFindings(
  value: CoursePaymentValue,
  price: unknown,
  termEnd: unknown,
): InstalmentFinding[] {
  const instalments = instalmentsPayload(value)
  if (!instalments) return []
  const priceGrosz = typeof price === 'string' ? toGrosz(price) : null
  return courseInstalmentFindings(instalments, priceGrosz, typeof termEnd === 'string' && termEnd ? termEnd : null)
}

function dayText(day: string, locale: string): string {
  const date = new Date(`${day}T00:00:00Z`)
  if (Number.isNaN(date.getTime())) return day
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(
    date,
  )
}

/**
 * The message of one problem (#1512): at an instalment it names the instalment ("Instalment 3 is due after the
 * course ends (19 Apr 2027)."); a problem the form cannot place names the rule only.
 */
export function instalmentFindingMessage(
  t: Translate,
  finding: InstalmentFinding,
  context: { price: unknown; termEnd: unknown; locale: string },
): string {
  if (finding.kind === 'count') {
    return t('payments.course.problems.count', { min: MIN_COURSE_INSTALMENTS, max: MAX_COURSE_INSTALMENTS })
  }
  if (finding.kind === 'sum') {
    const priceGrosz = typeof context.price === 'string' ? toGrosz(context.price) : null
    if (finding.total === undefined || priceGrosz === null) return t('payments.course.problems.sumAny')
    return t('payments.course.problems.sum', {
      total: formatMoney(finding.total, context.locale),
      price: formatMoney(priceGrosz, context.locale),
    })
  }
  if (finding.index === undefined) return t(`payments.course.problems.${finding.kind}Any`)
  const index = finding.index + 1
  if (finding.kind === 'afterTerm' && typeof context.termEnd === 'string' && context.termEnd) {
    return t('payments.course.problems.afterTerm', { index, date: dayText(context.termEnd, context.locale) })
  }
  if (finding.kind === 'afterTerm') return t('payments.course.problems.afterTermAny')
  return t(`payments.course.problems.${finding.kind}`, { index, previous: index - 1 })
}

export function CoursePaymentEditor({
  value,
  setValue,
  price,
  termEnd,
  error,
  t,
  locale,
}: {
  value: CoursePaymentValue
  setValue: (value: CoursePaymentValue) => void
  /** The fee's price as typed (PLN), for the split and the running sum. */
  price: unknown
  /** The course's last day as typed (`validTo`), for the check of the due dates. */
  termEnd?: unknown
  error?: string
  t: Translate
  locale: string
}) {
  const baseId = React.useId()
  const sumId = `${baseId}-sum`
  const errorId = `${baseId}-error`
  const listId = `${baseId}-instalments`
  const sumFieldId = `${baseId}-sum-field`
  const priceGrosz = typeof price === 'string' ? toGrosz(price) : null
  const total = value.rows.reduce((sum, row) => sum + (toGrosz(row.amount) ?? 0), 0)

  // After a refused save the problems stay on and follow the typing, so each mark clears as its instalment is fixed.
  const [checked, setChecked] = React.useState(false)
  const [seenError, setSeenError] = React.useState(error)
  const [seenMode, setSeenMode] = React.useState(value.mode)
  if (error !== seenError) {
    setSeenError(error)
    if (error) setChecked(true)
  }
  if (value.mode !== seenMode) {
    setSeenMode(value.mode)
    if (value.mode === 'single') setChecked(false)
  }
  const showProblems = value.mode === 'instalments' && (checked || Boolean(error))
  const findings = showProblems ? coursePaymentFindings(value, price, termEnd) : []
  const targetOf = (finding: InstalmentFinding): string => {
    const row = finding.index === undefined ? undefined : value.rows[finding.index]
    if (finding.kind === 'sum') return sumFieldId
    if (!row) return listId
    return finding.kind === 'amount' ? `${baseId}-${row.key}-amount` : `${baseId}-${row.key}-due`
  }
  const problems: FieldProblem[] = findings.map((finding) => ({
    fieldId: targetOf(finding),
    message: instalmentFindingMessage(t, finding, { price, termEnd, locale }),
  }))
  // A server refusal the form cannot see shows its message at the list.
  if (showProblems && error && problems.length === 0) problems.push({ fieldId: listId, message: error })
  const messageAt = (fieldId: string) => problems.find((problem) => problem.fieldId === fieldId)?.message ?? null
  // The focus moves once per refused save, not each time the first problem changes while typing. Open Mercato 0.11.0
  // `CrudForm` focuses its own error banner one animation frame after a refused save (`useRevealError`), so the move
  // waits two frames and lands on the instalment after it (#1930).
  const problemsRef = React.useRef(problems)
  React.useEffect(() => {
    problemsRef.current = problems
  })
  React.useEffect(() => {
    if (!error) return
    let frame = window.requestAnimationFrame(() => {
      frame = window.requestAnimationFrame(() => {
        focusFirstProblem(problemsRef.current)
      })
    })
    return () => {
      window.cancelAnimationFrame(frame)
    }
  }, [error])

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
      aria-describedby={error && value.mode === 'single' ? errorId : undefined}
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
          <ErrorSummary
            title={t('payments.course.problems.title')}
            problems={problems}
            data-testid="course-instalments-problems"
          />
          <ol
            id={listId}
            {...{ [FIELD_GROUP_ATTRIBUTE]: '' }}
            className="flex flex-col gap-3"
            data-testid="course-instalments"
          >
            {value.rows.map((row, index) => {
              const number = index + 1
              const dueId = `${baseId}-${row.key}-due`
              const amountId = `${baseId}-${row.key}-amount`
              return (
                <li
                  key={row.key}
                  className="flex flex-col gap-2 rounded-md border p-3"
                  data-testid="course-instalment-row"
                >
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                    <div className="flex flex-1 flex-col gap-1">
                      <Label htmlFor={dueId}>{t('payments.course.payment.rowDueOn', { index: number })}</Label>
                      <Input
                        id={dueId}
                        type="date"
                        required
                        aria-required="true"
                        value={row.dueOn}
                        {...fieldProblemProps(problems, dueId)}
                        onChange={(event) => {
                          update(row.key, { dueOn: event.target.value })
                        }}
                        data-testid="course-instalment-due-on"
                      />
                    </div>
                    <div className="flex flex-1 flex-col gap-1">
                      <Label htmlFor={amountId}>{t('payments.course.payment.rowAmount', { index: number })}</Label>
                      <Input
                        id={amountId}
                        inputMode="decimal"
                        required
                        aria-required="true"
                        value={row.amount}
                        {...fieldProblemProps(problems, amountId)}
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
                  </div>
                  <FieldErrorMessage fieldId={dueId} message={messageAt(dueId)} data-testid="course-instalment-error" />
                  <FieldErrorMessage
                    fieldId={amountId}
                    message={messageAt(amountId)}
                    data-testid="course-instalment-error"
                  />
                </li>
              )
            })}
          </ol>
          <FieldErrorMessage fieldId={listId} message={messageAt(listId)} data-testid="course-instalments-error" />
          <div id={sumFieldId} tabIndex={-1} className="flex flex-col gap-1">
            <p id={sumId} className="text-sm" aria-live="polite" data-testid="course-instalments-sum">
              {t('payments.course.payment.sum', {
                total: formatMoney(total, locale),
                price: priceGrosz !== null ? formatMoney(priceGrosz, locale) : '—',
              })}
            </p>
            <FieldErrorMessage
              fieldId={sumFieldId}
              message={messageAt(sumFieldId)}
              data-testid="course-instalments-sum-error"
            />
          </div>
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
      {error && value.mode === 'single' ? (
        <p id={errorId} className="text-destructive text-sm" role="alert" data-testid="course-payment-error">
          {error}
        </p>
      ) : null}
    </div>
  )
}
