// Documents in the D-041 sign-up form (participation declarations spec REQ-PD11, J-PD08, Q-PD10, Q-PD17, phase 3;
// #1699). Pure:
// - which documents a section's form asks for: the published, still asking club- and section-wide documents of that
//   section (a group-wide document is never in the form: the applicant does not pick the group for sure), club-wide
//   first, then by title, at most `SIGNUP_DOCUMENTS_MAX` (the per-module limit of the DD-J17 contract);
// - the question key of a version (`v` + its id's 32 hex digits): a version published while the form was open gives a
//   new key, so the submit refuses the old one and the form reads the new text again;
// - the public text page of a version (`/p/[club]/documents/[versionId]`) and which versions it may show;
// - whose confirmation an accepted application records: the guardian for a child's application, the applicant
//   themself for an adult's.
import type { CalendarDate } from '@vereino/core'
import type { ConfirmerRole } from './confirmers'
import type { DocumentStatus, ScopeKind } from './documents'
import { isAsking } from './status'

/** The most documents one form asks for (`QUESTIONS_PER_MODULE_MAX` of `enrolment`, DD-J17). */
export const SIGNUP_DOCUMENTS_MAX = 8

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const KEY = /^v([0-9a-f]{32})$/

/** Whether a value is a UUID (a version id of a public link). */
export function isUuid(value: string): boolean {
  return UUID.test(value)
}

/** The form's question key of a version: `v` and the id's hex digits (lower case). */
export function signupQuestionKey(versionId: string): string {
  return `v${versionId.replace(/-/g, '').toLowerCase()}`
}

/** The version id a question key stands for, or null for any other key. */
export function versionIdOfKey(key: string): string | null {
  const match = KEY.exec(key)
  if (!match) return null
  const hex = match[1]
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/** What the form needs of a document to decide whether it asks. */
export type SignupCandidate = {
  id: string
  title: string
  scopeKind: ScopeKind
  sectionId: string | null
  status: DocumentStatus
  validUntil: string | null
  currentVersionId: string | null
}

/** The documents a section's form asks for, in the form's order, at most `SIGNUP_DOCUMENTS_MAX`. */
export function signupDocuments<T extends SignupCandidate>(
  documents: readonly T[],
  sectionId: string,
  today: CalendarDate,
): T[] {
  return documents
    .filter(
      (document) =>
        document.currentVersionId !== null &&
        isAsking(document, today) &&
        (document.scopeKind === 'club' || (document.scopeKind === 'section' && document.sectionId === sectionId)),
    )
    .sort(
      (a, b) =>
        Number(a.scopeKind !== 'club') - Number(b.scopeKind !== 'club') ||
        a.title.localeCompare(b.title) ||
        a.id.localeCompare(b.id),
    )
    .slice(0, SIGNUP_DOCUMENTS_MAX)
}

/** The public text page of a version on the club's address. */
export function publicDocumentPath(clubSlug: string, versionId: string): string {
  return `/p/${encodeURIComponent(clubSlug)}/documents/${versionId}`
}

/**
 * Whether the public page shows a version of this document: a published (not archived, not deleted) club- or
 * section-wide document. A group-wide document, a draft and an archived one answer 404 (Q-PD17).
 */
export function isPublicDocument(document: {
  status: DocumentStatus
  scopeKind: ScopeKind
  deletedAt?: Date | null
}): boolean {
  return document.status === 'published' && document.scopeKind !== 'group' && !document.deletedAt
}

/**
 * Whether a submit may store an answer to a version of this document for the form's section: a published (not
 * archived, not deleted) club-wide document, or a section-wide one of that section. The version itself need not be
 * the current one: the answer names the exact version the form showed, even when a newer one was published meanwhile.
 */
export function signupAnswerAllowed(
  document: { status: DocumentStatus; scopeKind: ScopeKind; sectionId?: string | null; deletedAt?: Date | null },
  sectionId: string,
): boolean {
  if (!isPublicDocument(document)) return false
  return document.scopeKind === 'club' || document.sectionId === sectionId
}

/**
 * Whose confirmation an accepted application records: the guardian of a child's application (the acceptance always
 * names one), the applicant themself for an adult's own application (no guardian).
 */
export function signupConfirmer(persons: { participantPersonId: string; guardianPersonId: string | null }): {
  byPersonId: string
  byRole: ConfirmerRole
} {
  return persons.guardianPersonId && persons.guardianPersonId !== persons.participantPersonId
    ? { byPersonId: persons.guardianPersonId, byRole: 'guardian' }
    : { byPersonId: persons.participantPersonId, byRole: 'self' }
}
