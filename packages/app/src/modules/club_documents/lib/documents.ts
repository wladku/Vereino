// The document rules of `club_documents` (participation declarations spec *Domain Vocabulary* → Document, Scope,
// Status, Version, Draft text; DD-PD04, DD-PD08; #1697): kinds, scopes, statuses and their transitions, the limits of
// the title, the body and a correction's reason, the body normalisation and its SHA-256, and the checks a create, an
// edit and a publish run. Pure.
import { createHash } from 'node:crypto'

export const DOCUMENT_KINDS = ['membership', 'rules', 'term_participation', 'other'] as const
export type DocumentKind = (typeof DOCUMENT_KINDS)[number]

export const SCOPE_KINDS = ['club', 'section', 'group'] as const
export type ScopeKind = (typeof SCOPE_KINDS)[number]

export const DOCUMENT_STATUSES = ['draft', 'published', 'archived'] as const
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number]

export const TITLE_MAX = 120
export const BODY_MAX = 20_000
export const REASON_MAX = 200
/** The longest staff note of a paper confirmation (encrypted; phase 2). */
export const NOTE_MAX = 200

/** The scope of a document as stored: the ids that fit its kind, the others null. */
export type DocumentScope = { scopeKind: ScopeKind; sectionId: string | null; groupId: string | null }

/** `text` without the trailing characters in `chars`; linear, where `/[ \t]+$/` is quadratic on a long inner run. */
function trimEndOf(text: string, chars: string): string {
  let end = text.length
  while (end > 0 && chars.includes(text[end - 1])) end -= 1
  return text.slice(0, end)
}

/**
 * The body as stored, hashed, printed and shown (DD-PD08): line ends folded to `\n`, trailing spaces of each line and
 * blank lines around the text removed. Null for a body that is empty after that.
 */
export function normalizeBody(body: string | null | undefined): string | null {
  if (body === null || body === undefined) return null
  const lines = body
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => trimEndOf(line, ' \t'))
  const text = trimEndOf(lines.join('\n').replace(/^\n+/, ''), '\n')
  return text.length > 0 ? text : null
}

/** The SHA-256 (hex) of the exact body of a version. */
export function bodySha256(body: string): string {
  return createHash('sha256').update(body, 'utf8').digest('hex')
}

/** Null when the ids fit the scope kind: `club` none, `section` the section only, `group` the group only. */
export function scopeProblem(scope: {
  scopeKind: ScopeKind
  sectionId?: string | null
  groupId?: string | null
}): 'scope_mismatch' | null {
  const section = Boolean(scope.sectionId)
  const group = Boolean(scope.groupId)
  if (scope.scopeKind === 'club') return section || group ? 'scope_mismatch' : null
  if (scope.scopeKind === 'section') return section && !group ? null : 'scope_mismatch'
  return group && !section ? null : 'scope_mismatch'
}

/** The stored scope: the ids that fit the kind, the others null (call after `scopeProblem` passed). */
export function storedScope(scope: {
  scopeKind: ScopeKind
  sectionId?: string | null
  groupId?: string | null
}): DocumentScope {
  return {
    scopeKind: scope.scopeKind,
    sectionId: scope.scopeKind === 'section' ? (scope.sectionId ?? null) : null,
    groupId: scope.scopeKind === 'group' ? (scope.groupId ?? null) : null,
  }
}

/** Null when `validUntil` is not before `validFrom` (either may be absent). */
export function datesProblem(validFrom: string | null, validUntil: string | null): 'dates_inverted' | null {
  return validFrom && validUntil && validUntil < validFrom ? 'dates_inverted' : null
}

/**
 * What an edit may change: everything while the document was never published; after the first publish the kind and
 * the scope are fixed (the confirmations were given for them). An archived document is read-only.
 */
export function editProblem(
  current: { status: DocumentStatus; everPublished: boolean },
  change: { kindChanged: boolean; scopeChanged: boolean },
): 'wrong_status' | 'fixed_after_publish' | null {
  if (current.status === 'archived') return 'wrong_status'
  if (current.everPublished && (change.kindChanged || change.scopeChanged)) return 'fixed_after_publish'
  return null
}

export type PublishProblem = 'wrong_status' | 'empty_body' | 'body_too_long' | 'reason_required'

/**
 * Whether the draft text may become the next version. Version 1 always asks; a later version that does not ask again
 * is a correction and needs a reason of 1–200 characters (REQ-PD02).
 */
export function publishProblem(input: {
  status: DocumentStatus
  draftBody: string | null
  nextNumber: number
  asksAgain: boolean
  changeReason: string | null
}): PublishProblem | null {
  if (input.status === 'archived') return 'wrong_status'
  if (!input.draftBody) return 'empty_body'
  if (input.draftBody.length > BODY_MAX) return 'body_too_long'
  const reason = input.changeReason?.trim() ?? ''
  if (input.nextNumber > 1 && !input.asksAgain && reason.length === 0) return 'reason_required'
  return null
}

/** Whether a publish of `nextNumber` asks again: version 1 always does. */
export function versionAsksAgain(nextNumber: number, asksAgain: boolean): boolean {
  return nextNumber === 1 || asksAgain
}

/** The status after an archive (`published` only) or a restore (`archived` only); null when the move is not allowed. */
export function statusAfter(action: 'archive' | 'restore', status: DocumentStatus): DocumentStatus | null {
  if (action === 'archive') return status === 'published' ? 'archived' : null
  return status === 'archived' ? 'published' : null
}
