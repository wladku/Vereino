import { describe, expect, it } from '@jest/globals'
import { errorCodes } from '../error-codes'

describe('club_core error codes', () => {
  it('declares the place, institution, section, publication, upload and public page codes with their statuses and message keys', () => {
    expect(errorCodes).toEqual([
      { code: 'place_hierarchy_cycle', status: 422, messageKey: 'club_core.errors.place_hierarchy_cycle' },
      { code: 'place_reference_invalid', status: 422, messageKey: 'club_core.errors.place_reference_invalid' },
      { code: 'place_not_bookable', status: 422, messageKey: 'club_core.errors.place_not_bookable' },
      { code: 'place_has_children', status: 409, messageKey: 'club_core.errors.place_has_children' },
      {
        code: 'place_opening_hours_invalid',
        status: 422,
        messageKey: 'club_core.errors.place_opening_hours_invalid',
      },
      { code: 'external_place_exists', status: 409, messageKey: 'club_core.errors.external_place_exists' },
      { code: 'place_in_use', status: 409, messageKey: 'club_core.errors.place_in_use' },
      { code: 'institution_in_use', status: 409, messageKey: 'club_core.errors.institution_in_use' },
      { code: 'timezone_unknown', status: 422, messageKey: 'club_core.errors.timezone_unknown' },
      {
        code: 'account_age_threshold_out_of_range',
        status: 422,
        messageKey: 'club_core.errors.account_age_threshold_out_of_range',
      },
      {
        code: 'retention_months_out_of_range',
        status: 422,
        messageKey: 'club_core.errors.retention_months_out_of_range',
      },
      { code: 'club_name_invalid', status: 422, messageKey: 'club_core.errors.club_name_invalid' },
      { code: 'bank_account_invalid', status: 422, messageKey: 'club_core.errors.bank_account_invalid' },
      { code: 'accent_color_invalid', status: 422, messageKey: 'club_core.errors.accent_color_invalid' },
      { code: 'consent_text_too_long', status: 422, messageKey: 'club_core.errors.consent_text_too_long' },
      { code: 'pzpn_level_invalid', status: 400, messageKey: 'club_core.errors.pzpn_level_invalid' },
      { code: 'section_not_found', status: 404, messageKey: 'club_core.errors.section_not_found' },
      { code: 'section_has_active_groups', status: 409, messageKey: 'club_core.errors.section_has_active_groups' },
      { code: 'section_name_length', status: 422, messageKey: 'club_core.errors.section_name_length' },
      { code: 'section_name_taken', status: 409, messageKey: 'club_core.errors.section_name_taken' },
      { code: 'public_slug_taken', status: 409, messageKey: 'club_core.errors.public_slug_taken' },
      { code: 'slug_reserved', status: 400, messageKey: 'club_core.errors.slug_reserved' },
      { code: 'club_not_found', status: 404, messageKey: 'club_core.errors.club_not_found' },
      { code: 'offboarding_not_due', status: 409, messageKey: 'club_core.errors.offboarding_not_due' },
      { code: 'export_unavailable', status: 409, messageKey: 'club_core.errors.export_unavailable' },
      { code: 'export_running', status: 409, messageKey: 'club_core.errors.export_running' },
      { code: 'export_not_found', status: 404, messageKey: 'club_core.errors.export_not_found' },
      { code: 'publication_slug_required', status: 422, messageKey: 'club_core.errors.publication_slug_required' },
      {
        code: 'publication_requests_need_calendar',
        status: 422,
        messageKey: 'club_core.errors.publication_requests_need_calendar',
      },
      {
        code: 'section_public_slug_required',
        status: 422,
        messageKey: 'club_core.errors.section_public_slug_required',
      },
      {
        code: 'place_public_slug_required',
        status: 422,
        messageKey: 'club_core.errors.place_public_slug_required',
      },
      { code: 'publication_forbidden', status: 403, messageKey: 'club_core.errors.publication_forbidden' },
      { code: 'upload_file_missing', status: 400, messageKey: 'club_core.errors.upload_file_missing' },
      { code: 'logo_format_unsupported', status: 422, messageKey: 'club_core.errors.logo_format_unsupported' },
      { code: 'logo_too_large', status: 422, messageKey: 'club_core.errors.logo_too_large' },
      { code: 'material_format_unsupported', status: 422, messageKey: 'club_core.errors.material_format_unsupported' },
      { code: 'material_too_large', status: 422, messageKey: 'club_core.errors.material_too_large' },
      {
        code: 'place_file_format_unsupported',
        status: 422,
        messageKey: 'club_core.errors.place_file_format_unsupported',
      },
      { code: 'place_file_too_large', status: 422, messageKey: 'club_core.errors.place_file_too_large' },
      { code: 'place_photos_limit_reached', status: 422, messageKey: 'club_core.errors.place_photos_limit_reached' },
      { code: 'contract_overlap', status: 409, messageKey: 'club_core.errors.contract_overlap' },
      { code: 'contract_party_invalid', status: 422, messageKey: 'club_core.errors.contract_party_invalid' },
      { code: 'contract_terms_invalid', status: 422, messageKey: 'club_core.errors.contract_terms_invalid' },
      {
        code: 'contract_attachment_format_unsupported',
        status: 422,
        messageKey: 'club_core.errors.contract_attachment_format_unsupported',
      },
      {
        code: 'contract_attachment_too_large',
        status: 422,
        messageKey: 'club_core.errors.contract_attachment_too_large',
      },
      { code: 'public_page_not_found', status: 404, messageKey: 'club_core.errors.public_page_not_found' },
      { code: 'public_page_disabled', status: 404, messageKey: 'club_core.errors.public_page_disabled' },
      { code: 'public_events_disabled', status: 404, messageKey: 'club_core.errors.public_events_disabled' },
      {
        code: 'public_club_event_not_found',
        status: 404,
        messageKey: 'club_core.errors.public_club_event_not_found',
      },
    ])
  })
})
