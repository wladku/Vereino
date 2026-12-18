// Error codes owned by `club_core` (engineering standards S6.7; club spec *API, Command, and Error Contracts* and
// glossary *Place*, *Logo*, *Publication*; UX parity spec REQ-U02). Thrown through `api/errors.ts`.
import type { ErrorCodeTable } from '@vereino/core'

export const errorCodes = [
  { code: 'place_hierarchy_cycle', status: 422, messageKey: 'club_core.errors.place_hierarchy_cycle' },
  { code: 'place_reference_invalid', status: 422, messageKey: 'club_core.errors.place_reference_invalid' },
  { code: 'place_not_bookable', status: 422, messageKey: 'club_core.errors.place_not_bookable' },
  { code: 'place_has_children', status: 409, messageKey: 'club_core.errors.place_has_children' },
  // Facilities spec DD-41 (#121): windows out of order or overlapping, or seasons covering a date twice.
  { code: 'place_opening_hours_invalid', status: 422, messageKey: 'club_core.errors.place_opening_hours_invalid' },
  // Club events spec REQ-T06 (#377): a live place with the same name and address (trimmed, case-insensitive) already
  // exists — `details.placeId` names it; the undo of an added external place is refused once something points at it.
  { code: 'external_place_exists', status: 409, messageKey: 'club_core.errors.external_place_exists' },
  { code: 'place_in_use', status: 409, messageKey: 'club_core.errors.place_in_use' },
  { code: 'institution_in_use', status: 409, messageKey: 'club_core.errors.institution_in_use' },
  // Club settings and institutions (#87): a known IANA zone, the 13–18 threshold, a club name, an NRB bank account.
  { code: 'timezone_unknown', status: 422, messageKey: 'club_core.errors.timezone_unknown' },
  {
    code: 'account_age_threshold_out_of_range',
    status: 422,
    messageKey: 'club_core.errors.account_age_threshold_out_of_range',
  },
  // The former participants' retention period (REQ-041; #471): 1–120 months.
  { code: 'retention_months_out_of_range', status: 422, messageKey: 'club_core.errors.retention_months_out_of_range' },
  { code: 'club_name_invalid', status: 422, messageKey: 'club_core.errors.club_name_invalid' },
  { code: 'bank_account_invalid', status: 422, messageKey: 'club_core.errors.bank_account_invalid' },
  { code: 'accent_color_invalid', status: 422, messageKey: 'club_core.errors.accent_color_invalid' },
  // The club's consent texts (people life-cycle spec REQ-L10; #309): at most 1000 characters per text.
  { code: 'consent_text_too_long', status: 422, messageKey: 'club_core.errors.consent_text_too_long' },
  // The PZPN certification (SZSP copy view spec REQ-SZ01; #1020): a level outside green, bronze, silver, gold; a school
  // section that is not a live section of the club.
  { code: 'pzpn_level_invalid', status: 400, messageKey: 'club_core.errors.pzpn_level_invalid' },
  { code: 'section_not_found', status: 404, messageKey: 'club_core.errors.section_not_found' },
  // Sections (UX parity spec DD-U04, DD-U05, DD-U07): no deactivation or delete under active groups; names 2–80 on
  // create and rename, unique case-insensitively among the club's live sections.
  { code: 'section_has_active_groups', status: 409, messageKey: 'club_core.errors.section_has_active_groups' },
  { code: 'section_name_length', status: 422, messageKey: 'club_core.errors.section_name_length' },
  { code: 'section_discipline_unknown', status: 422, messageKey: 'club_core.errors.section_discipline_unknown' },
  { code: 'section_vocabulary_unknown', status: 422, messageKey: 'club_core.errors.section_vocabulary_unknown' },
  { code: 'club_vocabulary_unknown', status: 422, messageKey: 'club_core.errors.club_vocabulary_unknown' },
  { code: 'section_discipline_in_use', status: 409, messageKey: 'club_core.errors.section_discipline_in_use' },
  { code: 'section_name_taken', status: 409, messageKey: 'club_core.errors.section_name_taken' },
  // Publication (#29): the club's slug is globally unique, a section's slug unique in the club.
  { code: 'public_slug_taken', status: 409, messageKey: 'club_core.errors.public_slug_taken' },
  // Many clubs spec glossary *Club address* (#630): a club's slug is its subdomain, so the instance's own host names and
  // the cell labels are refused (`lib/club-onboarding.ts` `RESERVED_CLUB_SLUGS`).
  { code: 'slug_reserved', status: 400, messageKey: 'club_core.errors.slug_reserved' },
  // A club leaving the instance (many clubs spec phase 4, J-M03; #632): the operator named no live club, or deletion was
  // asked for before the notice period ended.
  { code: 'club_not_found', status: 404, messageKey: 'club_core.errors.club_not_found' },
  { code: 'offboarding_not_due', status: 409, messageKey: 'club_core.errors.offboarding_not_due' },
  // The administrator's own export (E22-S06b, #676): offered only while a notice is recorded, one at a time, and the
  // download needs a finished archive.
  { code: 'export_unavailable', status: 409, messageKey: 'club_core.errors.export_unavailable' },
  { code: 'export_running', status: 409, messageKey: 'club_core.errors.export_running' },
  { code: 'export_not_found', status: 404, messageKey: 'club_core.errors.export_not_found' },
  // The archive was stored where the serving process cannot read it (app and worker without shared storage, #1381).
  { code: 'export_unreachable', status: 404, messageKey: 'club_core.errors.export_unreachable' },
  { code: 'publication_slug_required', status: 422, messageKey: 'club_core.errors.publication_slug_required' },
  // Online booking requests need the facility calendar (navigation spec REQ-N12, DD-N13; #262).
  {
    code: 'publication_requests_need_calendar',
    status: 422,
    messageKey: 'club_core.errors.publication_requests_need_calendar',
  },
  { code: 'section_public_slug_required', status: 422, messageKey: 'club_core.errors.section_public_slug_required' },
  // A place with a public calendar needs its own slug, unique among the club's live places (#124).
  { code: 'place_public_slug_required', status: 422, messageKey: 'club_core.errors.place_public_slug_required' },
  { code: 'publication_forbidden', status: 403, messageKey: 'club_core.errors.publication_forbidden' },
  // Logos and materials (#29, glossary *Logo*): checked by their magic bytes; no SVG.
  { code: 'upload_file_missing', status: 400, messageKey: 'club_core.errors.upload_file_missing' },
  { code: 'logo_format_unsupported', status: 422, messageKey: 'club_core.errors.logo_format_unsupported' },
  { code: 'logo_too_large', status: 422, messageKey: 'club_core.errors.logo_too_large' },
  { code: 'material_format_unsupported', status: 422, messageKey: 'club_core.errors.material_format_unsupported' },
  { code: 'material_too_large', status: 422, messageKey: 'club_core.errors.material_too_large' },
  // Place files (UX parity spec, REQ-U03; #86): a photo is PNG, JPEG or WebP up to 5 MB, the regulations a PDF up to
  // 10 MB; at most 10 live photos per place.
  { code: 'place_file_format_unsupported', status: 422, messageKey: 'club_core.errors.place_file_format_unsupported' },
  { code: 'place_file_too_large', status: 422, messageKey: 'club_core.errors.place_file_too_large' },
  { code: 'place_photos_limit_reached', status: 422, messageKey: 'club_core.errors.place_photos_limit_reached' },
  // Contracts (#96; README B-07): active contracts of one kind for one party never overlap; a coach contract is with a
  // known person and carries every rate of the club's settlement model.
  { code: 'contract_overlap', status: 409, messageKey: 'club_core.errors.contract_overlap' },
  { code: 'contract_party_invalid', status: 422, messageKey: 'club_core.errors.contract_party_invalid' },
  { code: 'contract_terms_invalid', status: 422, messageKey: 'club_core.errors.contract_terms_invalid' },
  // The signed contract PDF (people life-cycle spec REQ-L12, *API* row `/api/club_core/contracts/{id}/attachment`; #312).
  {
    code: 'contract_attachment_format_unsupported',
    status: 422,
    messageKey: 'club_core.errors.contract_attachment_format_unsupported',
  },
  { code: 'contract_attachment_too_large', status: 422, messageKey: 'club_core.errors.contract_attachment_too_large' },
  // Sessionless public pages (DD-23, DD-35): an unknown slug, a section that is not public and a section of another
  // club answer the same 404; a club that does not publish its page answers its own 404.
  { code: 'public_page_not_found', status: 404, messageKey: 'club_core.errors.public_page_not_found' },
  { code: 'public_page_disabled', status: 404, messageKey: 'club_core.errors.public_page_disabled' },
  // The Events page P-06 (navigation spec REQ-N13, #263) while the club does not publish its page or the `events` block.
  { code: 'public_events_disabled', status: 404, messageKey: 'club_core.errors.public_events_disabled' },
  // The tournament page P-T1 (club events spec REQ-T09, #381): an unknown slug, an event that is not public and one
  // without a live part answer the same 404.
  { code: 'public_club_event_not_found', status: 404, messageKey: 'club_core.errors.public_club_event_not_found' },
  // The club finder (Google Play spec REQ-GP02, DD-GP02; #1191): a label that cannot be a club's address, and one that
  // names no live club (or a lookup off the instance host) — the second answers like any unknown label.
  { code: 'club_finder_label_invalid', status: 400, messageKey: 'club_core.errors.club_finder_label_invalid' },
  { code: 'club_finder_not_found', status: 404, messageKey: 'club_core.errors.club_finder_not_found' },
  // The club list of the instance (#1537, D-063 point 2): asked by a tenant that holds a club, or without a caller.
  { code: 'club_list_refused', status: 403, messageKey: 'club_core.errors.club_list_refused' },
  // The club access state's guards (club access state spec REQ-AS04, #1529; moved from the pilot register, #1027), only
  // while restrictions are active: a write in a restricted club …
  { code: 'club_read_only', status: 403, messageKey: 'club_core.errors.club_read_only' },
  // … any request of a user without the `club_admin` grant of such a club …
  { code: 'club_access_lapsed', status: 403, messageKey: 'club_core.errors.club_access_lapsed' },
  // … and a sessionless public flow (application, entry, rental request, order link) that would take a new person's
  // data into such a club (#1233, security report M-2).
  { code: 'club_unavailable', status: 403, messageKey: 'club_core.errors.club_unavailable' },
] as const satisfies ErrorCodeTable

export type ClubCoreErrorCode = (typeof errorCodes)[number]['code']
