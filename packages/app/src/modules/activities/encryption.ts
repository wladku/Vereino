// At-rest encryption of `activities` (club spec `encryption.ts` row for phase 2: the substitution reason; DD-12; P-09;
// E06-S13 #95): the reason a coach gives for an absence, or a coordinator for a substitution, is free text that may
// name health or family matters. It has no equality lookup, so it carries no hash sibling, and it is not searched.
import type { ModuleEncryptionMap } from '@open-mercato/shared/modules/encryption'
import { encryptedField } from '@/modules/foundation'

export const SUBSTITUTION_ENTRY_ENTITY_ID = 'activities:substitution_entry'

export const substitutionReason = encryptedField({ entityId: SUBSTITUTION_ENTRY_ENTITY_ID, field: 'reason' })

// Absence notices spec DD-AN06 (#1420): the guardian's note and the withdrawal reason are free text that may hold health
// data despite the form's warning; no lookup, no hash sibling. The category stays a plain code (the coordinator's list
// orders by it).
export const ABSENCE_NOTICE_ENTITY_ID = 'activities:absence_notice'

export const absenceNoticeNote = encryptedField({ entityId: ABSENCE_NOTICE_ENTITY_ID, field: 'note' })
export const absenceNoticeCloseReason = encryptedField({ entityId: ABSENCE_NOTICE_ENTITY_ID, field: 'close_reason' })

// Coach substitutions spec phase 1 (#1581): the requesting coach's note to colleagues is free text about a person
// (L-CS01: it may reveal health data); no lookup, no hash sibling.
export const COVER_REQUEST_ENTITY_ID = 'activities:cover_request'

export const coverRequestNote = encryptedField({ entityId: COVER_REQUEST_ENTITY_ID, field: 'note' })

export const defaultEncryptionMaps: ModuleEncryptionMap[] = [
  { entityId: SUBSTITUTION_ENTRY_ENTITY_ID, fields: [substitutionReason.mapEntry] },
  { entityId: ABSENCE_NOTICE_ENTITY_ID, fields: [absenceNoticeNote.mapEntry, absenceNoticeCloseReason.mapEntry] },
  { entityId: COVER_REQUEST_ENTITY_ID, fields: [coverRequestNote.mapEntry] },
]

export default defaultEncryptionMaps
