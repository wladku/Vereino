// Error codes owned by `club_documents` (engineering standards S6.7; participation declarations spec *API, Command,
// and Error Contracts*; #1697). Thrown through `api/errors.ts`. A stale lock token answers the platform's
// `optimistic_lock_conflict`.
import type { ErrorCodeTable } from '@vereino/core'

export const errorCodes = [
  // An unknown document, one of another club, or one the caller may not read (a club B id answers like an unknown one).
  { code: 'club_documents_not_found', status: 404, messageKey: 'club_documents.errors.club_documents_not_found' },
  // An unknown, draft or other-club version, or a version the caller may not print.
  {
    code: 'club_documents_version_not_found',
    status: 404,
    messageKey: 'club_documents.errors.club_documents_version_not_found',
  },
  // An unknown confirmation, one of another club, or one the caller may not read.
  {
    code: 'club_documents_confirmation_not_found',
    status: 404,
    messageKey: 'club_documents.errors.club_documents_confirmation_not_found',
  },
  // An unknown section or group of the scope, or one of another club.
  {
    code: 'club_documents_scope_not_found',
    status: 404,
    messageKey: 'club_documents.errors.club_documents_scope_not_found',
  },
  // Invalid fields: the scope ids do not fit the scope kind, `validUntil` before `validFrom`, a too long body.
  { code: 'club_documents_invalid', status: 422, messageKey: 'club_documents.errors.club_documents_invalid' },
  // Publish with an empty draft text.
  { code: 'club_documents_empty_body', status: 422, messageKey: 'club_documents.errors.club_documents_empty_body' },
  // A correction (a later version that does not ask again) without a reason.
  {
    code: 'club_documents_reason_required',
    status: 422,
    messageKey: 'club_documents.errors.club_documents_reason_required',
  },
  // The action does not fit the document's status (edit an archived one, archive a draft, restore a published one),
  // or a change of the kind or scope after the first publish.
  {
    code: 'club_documents_wrong_status',
    status: 409,
    messageKey: 'club_documents.errors.club_documents_wrong_status',
  },
  // A confirmation of a version that is no longer the current one (REQ-PD02): the page reloads the new text.
  {
    code: 'club_documents_version_changed',
    status: 409,
    messageKey: 'club_documents.errors.club_documents_version_changed',
  },
  // The caller is neither the adult subject nor an active guardian of the minor subject (REQ-PD05).
  {
    code: 'club_documents_not_confirmer',
    status: 403,
    messageKey: 'club_documents.errors.club_documents_not_confirmer',
  },
  // "Remind" when every confirmer of the missing people was reminded about this document within the last 3 days
  // (phase 2, REQ-PD07, Q-PD05): the answer names `nextAllowedOn`.
  {
    code: 'club_documents_reminder_too_soon',
    status: 429,
    messageKey: 'club_documents.errors.club_documents_reminder_too_soon',
  },
] as const satisfies ErrorCodeTable

export type ClubDocumentsErrorCode = (typeof errorCodes)[number]['code']
