// Error codes owned by `account_links` (engineering standards S6.7; guardian account spec *API, Command, and Error
// Contracts*, BR-GA1…BR-GA6; #1139). Thrown through `api/errors.ts`. Every route answers 404 `account_links_off` while
// `VEREINO_ACCOUNT_LINKS` is unset or no club domain is configured; an unknown code, one of another club's address and
// a membership outside the caller's account answer 404 like an unknown id (D-034).
import type { ErrorCodeTable } from '@vereino/core'

export const errorCodes = [
  { code: 'account_links_off', status: 404, messageKey: 'account_links.errors.account_links_off' },
  // The invitation's club starts a link: an unknown or invalid invitation and an unknown club address answer alike.
  { code: 'link_request_invalid', status: 404, messageKey: 'account_links.errors.link_request_invalid' },
  // A handoff code: unknown or for another club's address (404), expired or used (410).
  { code: 'handoff_not_found', status: 404, messageKey: 'account_links.errors.handoff_not_found' },
  { code: 'handoff_expired', status: 410, messageKey: 'account_links.errors.handoff_expired' },
  // BR-GA5: the signed-in user and the invited user have different e-mail addresses; nothing is written.
  { code: 'email_mismatch', status: 403, messageKey: 'account_links.errors.email_mismatch' },
  // BR-GA1, BR-GA2.
  { code: 'already_linked', status: 409, messageKey: 'account_links.errors.already_linked' },
  { code: 'club_already_linked', status: 409, messageKey: 'account_links.errors.club_already_linked' },
  // BR-GA3: another link of the same account changed it first; retry.
  { code: 'conflict', status: 409, messageKey: 'account_links.errors.conflict' },
  { code: 'membership_not_found', status: 404, messageKey: 'account_links.errors.membership_not_found' },
  { code: 'return_path_invalid', status: 422, messageKey: 'account_links.errors.return_path_invalid' },
  // Phase 4 (#1142, J-GA05, J-GA06): the receiving club's address names no other club; no open merge request for the
  // session; one or both codes wrong (an attempt counted); five wrong attempts lock the request for 15 minutes (429:
  // S6.7 has no 423, and the person may retry later); a request older than 15 minutes; an unlink without the row's
  // version.
  { code: 'merge_address_unknown', status: 404, messageKey: 'account_links.errors.merge_address_unknown' },
  { code: 'merge_not_found', status: 404, messageKey: 'account_links.errors.merge_not_found' },
  { code: 'merge_code_wrong', status: 400, messageKey: 'account_links.errors.merge_code_wrong' },
  { code: 'merge_locked', status: 429, messageKey: 'account_links.errors.merge_locked' },
  { code: 'merge_expired', status: 410, messageKey: 'account_links.errors.merge_expired' },
  { code: 'version_required', status: 400, messageKey: 'account_links.errors.version_required' },
  // "All clubs" (#1141): the agenda's dates are not `YYYY-MM-DD`, inverted, or span more than 31 days.
  { code: 'range_invalid', status: 400, messageKey: 'account_links.errors.range_invalid' },
] as const satisfies ErrorCodeTable

export type AccountLinksErrorCode = (typeof errorCodes)[number]['code']
