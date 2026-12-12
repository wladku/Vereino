// The problems of a course's instalments as the fee form shows them (#1512, required-field rule #1331): not one
// sentence for the whole list but each problem at the instalment that has it — a missing due date, an amount that is
// not above zero, a due date not after the one before, a due date after the term — and the count and the sum at the
// list. The server's refusal (422 `course_instalments_invalid` with `problem`) names one rule; `findingsForProblem`
// places it at the row that breaks it, or at the list when the form cannot tell which.
import { MAX_COURSE_INSTALMENTS, MIN_COURSE_INSTALMENTS, type CourseInstalmentsProblem } from './payments-rules'

/** A problem the form shows: the server's rules plus a due date not given yet (`dueOn`). */
export type InstalmentFindingKind = CourseInstalmentsProblem | 'dueOn'

/**
 * One problem: `index` is the 0-based instalment it belongs to (absent for the count, the sum and a server problem
 * the form cannot place); `total` is the instalments' sum in grosz for `sum`.
 */
export type InstalmentFinding = { kind: InstalmentFindingKind; index?: number; total?: number }

/** One instalment as typed: its due date (`''` when empty) and its amount in grosz (NaN when unreadable). */
export type TypedInstalment = { dueOn: string; amount: number }

const COURSE_INSTALMENTS_PROBLEMS: readonly string[] = ['count', 'amount', 'sum', 'order', 'afterTerm']

/** The `problem` of a 422 `course_instalments_invalid`, or null for anything else. */
export function courseInstalmentsProblemOf(value: unknown): CourseInstalmentsProblem | null {
  return typeof value === 'string' && COURSE_INSTALMENTS_PROBLEMS.includes(value)
    ? (value as CourseInstalmentsProblem)
    : null
}

function rowFinding(rows: readonly TypedInstalment[], index: number, termEnd: string | null): InstalmentFinding | null {
  const row = rows[index]
  if (!row.dueOn) return { kind: 'dueOn', index }
  if (!Number.isInteger(row.amount) || row.amount <= 0) return { kind: 'amount', index }
  const previous = index > 0 ? rows[index - 1].dueOn : ''
  if (previous && row.dueOn <= previous) return { kind: 'order', index }
  if (termEnd && row.dueOn > termEnd) return { kind: 'afterTerm', index }
  return null
}

/**
 * Every problem of the typed instalments, in the order the form shows them: the count, then each instalment's first
 * problem, then the sum (only when every amount is readable and the price is known). `price` is in grosz (null when
 * the price field is empty or unreadable); `termEnd` is the course's last day (null when not given yet).
 */
export function courseInstalmentFindings(
  rows: readonly TypedInstalment[],
  price: number | null,
  termEnd: string | null,
): InstalmentFinding[] {
  const findings: InstalmentFinding[] = []
  if (rows.length < MIN_COURSE_INSTALMENTS || rows.length > MAX_COURSE_INSTALMENTS) findings.push({ kind: 'count' })
  for (let index = 0; index < rows.length; index += 1) {
    const finding = rowFinding(rows, index, termEnd)
    if (finding) findings.push(finding)
  }
  const readable = rows.every((row) => Number.isInteger(row.amount) && row.amount > 0)
  const total = rows.reduce((sum, row) => sum + (Number.isInteger(row.amount) ? row.amount : 0), 0)
  if (readable && price !== null && price > 0 && total !== price) findings.push({ kind: 'sum', total })
  return findings
}

/**
 * The problems to show for the server's refusal: the form's own problems of that kind, or the bare kind (shown at the
 * list) when the form finds none — the server's word stands even when the form does not see why.
 */
export function findingsForProblem(
  findings: readonly InstalmentFinding[],
  problem: CourseInstalmentsProblem,
): InstalmentFinding[] {
  const matching = findings.filter((finding) => finding.kind === problem)
  return matching.length ? matching : [{ kind: problem }]
}
