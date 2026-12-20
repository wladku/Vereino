// Bulk decisions on an import's review queue (#1796): a sheet without a PESEL or identifier column puts every row in
// `review`, and deciding a hundred rows one by one is not usable. "Create all" and "Skip all" decide every row still
// waiting for a decision in one step. A waiting row whose participant or guardian has the same first and last name and
// birth date as a live person of the club (a possible match) is never created in bulk: it stays for a manual decision
// (match, create or skip), as the issue's recommended default says. Names are encrypted without a lookup hash, so the
// service narrows the club's persons by the plain birth date and this file compares the normalised names in memory.
import { normalizeName } from './duplicate-candidates'
import type { NormalizedImportRow } from './import-rules'

export const IMPORT_BULK_ACTIONS = ['create', 'skip'] as const
export type ImportBulkAction = (typeof IMPORT_BULK_ACTIONS)[number]

/** A live person of the club, decrypted, as the possible-match read returns it. */
export type ImportMatchPerson = { firstName: string | null; lastName: string | null; birthDate: string | null }

type NamedPerson = { firstName: string | null; lastName: string | null; birthDate: string | null }

/** The comparison key of a person: birth date and normalised names; null without a birth date or a last name. */
function matchKey(person: NamedPerson): string | null {
  const lastName = normalizeName(person.lastName)
  if (!person.birthDate || lastName === '') return null
  return JSON.stringify([person.birthDate, normalizeName(person.firstName), lastName])
}

/** The birth dates of every person of the rows (any slot), unique and sorted. */
export function importBirthDates(rows: readonly NormalizedImportRow[]): string[] {
  const dates = new Set<string>()
  for (const row of rows) {
    for (const values of Object.values(row.persons)) if (values.birthDate) dates.add(values.birthDate)
  }
  return [...dates].sort()
}

/**
 * The numbers of the rows with a possible match: one of the row's persons has a birth date and a last name, and a
 * person of `persons` has the same birth date and the same normalised first and last names.
 */
export function possibleMatchRowNos(
  rows: readonly NormalizedImportRow[],
  persons: readonly ImportMatchPerson[],
): Set<number> {
  const known = new Set(persons.map(matchKey).filter((key): key is string => key !== null))
  const found = new Set<number>()
  for (const row of rows) {
    const keys = Object.values(row.persons).map(matchKey)
    if (keys.some((key) => key !== null && known.has(key))) found.add(row.rowNo)
  }
  return found
}

/** A row still waiting for a decision, as the bulk command sees it. */
export type BulkCandidate = { id: string; rowNo: number; possibleMatch: boolean }

/** What a bulk action decides: the ids it decides and the numbers of the rows it leaves for a manual decision. */
export type BulkDecisionPlan = { decide: string[]; left: number[] }

/**
 * Which waiting rows a bulk action decides: `skip` every one; `create` every one without a possible match and leaves
 * the others for a manual decision. Both lists follow the row numbers.
 */
export function planBulkDecision(rows: readonly BulkCandidate[], action: ImportBulkAction): BulkDecisionPlan {
  const plan: BulkDecisionPlan = { decide: [], left: [] }
  for (const row of [...rows].sort((a, b) => a.rowNo - b.rowNo)) {
    if (action === 'create' && row.possibleMatch) plan.left.push(row.rowNo)
    else plan.decide.push(row.id)
  }
  return plan
}
