// Client-side types and helpers of the bulk import pages (#28): rows as `/api/people/imports/**` returns them, the
// field and classification labels, the membership outcome of a row's group (#65) and the error code of a failed call.
// Authorization stays on the routes.
import type { StatusBadgeVariant } from '@open-mercato/ui/primitives/status-badge'
import type { ImportPersonField, ImportSlot } from '../../lib/import-mapping'
import type { Translate } from '../client-helpers'

export const IMPORTS_HREF = '/backend/people/imports'

export type ImportStatus = 'previewed' | 'committed' | 'cancelled' | 'undone'
export type ImportClassification = 'new' | 'matched' | 'review' | 'error'
export type ImportDecisionAction = 'match' | 'create' | 'skip'

export type PersonRefRow = { personId: string; name: string | null }

export type ImportSummaryRow = Partial<
  Record<
    | ImportClassification
    | 'created'
    | 'updated'
    | 'linked'
    | 'skipped'
    | 'membershipsCreated'
    | 'membershipsExisting'
    | 'membershipsPending',
    number
  >
>

export type ImportRow = {
  id: string
  status: ImportStatus
  fileFormat: 'csv' | 'xlsx'
  rowCount: number
  summary: ImportSummaryRow
  header: string[]
  mapping: Record<string, number | undefined>
  createdBy: PersonRefRow
  committedBy: PersonRefRow | null
  createdAt: string
  committedAt: string | null
  cancelledAt: string | null
  purgedAt: string | null
  fileAvailable: boolean
  pendingDecisions: number
  /** Of `pendingDecisions`, the rows with a possible match, which "Create all" leaves waiting (#1796). */
  pendingPossibleMatches: number | null
  canCreateMemberships: boolean
  /** The commit's progress job while it runs and shortly after (#585). */
  commitProgress: {
    jobId: string
    status: 'pending' | 'running' | 'completed' | 'failed' | 'cancelled'
    processedCount: number
    totalCount: number | null
    progressPercent: number
  } | null
  updatedAt: string
}

export type ImportPersonValuesRow = Record<ImportPersonField, string | null>

export type ImportRowRow = {
  id: string
  rowNo: number
  classification: ImportClassification
  decision: ImportDecisionAction | null
  decisionPerson: PersonRefRow | null
  matchedPerson: PersonRefRow | null
  errorCode: string | null
  errorColumn: string | null
  reviewReason: string | null
  needsDecision: boolean
  /** Waiting for a decision, with a possible match in the club (#1796). */
  possibleMatch: boolean
  groupName: string | null
  membershipStatus: string | null
  membershipPreview: 'group_found' | 'group_not_found' | 'group_ambiguous' | 'groups_not_enabled' | null
  committedAt: string | null
  participantPersonId: string | null
  values: { persons: Partial<Record<ImportSlot, ImportPersonValuesRow>>; group: string | null } | null
  updatedAt: string
}

export type Paged<T> = { items: T[]; total: number; page: number; pageSize: number; totalPages: number }

export const STATUS_VARIANTS: Record<ImportStatus, StatusBadgeVariant> = {
  previewed: 'info',
  committed: 'success',
  cancelled: 'neutral',
  undone: 'neutral',
}

/** One reason of a refused undo (`import_undo_blocked`, #2102): by row number and person id, never a name. */
export type ImportUndoReason = { code: string; personId?: string; rowNo?: number; module?: string }

export const CLASSIFICATION_VARIANTS: Record<ImportClassification, StatusBadgeVariant> = {
  new: 'info',
  matched: 'success',
  review: 'warning',
  error: 'error',
}

export const CLASSIFICATIONS: readonly ImportClassification[] = ['new', 'matched', 'review', 'error']

export function valuesName(values: ImportPersonValuesRow | undefined): string {
  return [values?.firstName, values?.lastName].filter(Boolean).join(' ')
}

/** A date-time in the UI language (#1984); callers pass `useLocale()`. */
export { instantLabel } from '../../lib/import-display'

/**
 * The membership state of a row's group (#65): before the commit what the commit would do, after it the stored outcome
 * (`lib/import-rules.ts`). Done states read as success or neutral, waiting ones as a warning.
 */
const MEMBERSHIP_VARIANTS: Partial<Record<string, StatusBadgeVariant>> = {
  group_found: 'info',
  membership_created: 'success',
  membership_existed: 'neutral',
  participant_missing: 'neutral',
}

export function membershipState(row: ImportRowRow): { key: string; variant: StatusBadgeVariant } | null {
  const key = row.membershipStatus ?? row.membershipPreview
  if (!key) return null
  return { key, variant: MEMBERSHIP_VARIANTS[key] ?? 'warning' }
}

/** The translated text of a row problem or review reason (codes declared in `lib/import-rules.ts`). */
export function rowProblem(t: Translate, row: ImportRowRow): string | null {
  if (row.errorCode) {
    const text = t(`people.imports.rowErrors.${row.errorCode}`)
    return row.errorColumn ? t('people.imports.rows.problemInColumn', { problem: text, column: row.errorColumn }) : text
  }
  if (row.reviewReason) return t(`people.imports.reviewReasons.${row.reviewReason}`)
  return null
}

/** The answer of `POST /api/people/imports/{id}/decisions` (#1796). */
export type ImportBulkOutcome = {
  action: 'create' | 'skip'
  decided: number
  possibleMatchRowNos: number[]
  errorRowCount: number
}
