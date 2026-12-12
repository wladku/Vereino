// Error codes owned by the foundation (foundation spec *API, Command, and Error Contracts*; S6.7). Thrown through
// `api/errors.ts`. The optimistic-lock conflict (409 `optimistic_lock_conflict`) is the platform's reserved code:
// `enforceCommandOptimisticLockWithGuards` throws it, so it is not redeclared here (`contracts:check` rejects a
// redeclaration). `account_age_below_threshold` and `account_exists` belong to `people`.
import type { ErrorCodeTable } from '@vereino/core'

export const errorCodes = [
  { code: 'scope_denied', status: 403, messageKey: 'foundation.errors.scope_denied' },
  { code: 'validity_inverted', status: 422, messageKey: 'foundation.errors.validity_inverted' },
  { code: 'email_taken', status: 409, messageKey: 'foundation.errors.email_taken' },
  { code: 'locale_unsupported', status: 422, messageKey: 'foundation.errors.locale_unsupported' },
  // Foundation II (DD-G14): thrown by `services/recurrence.ts` and `services/transitions.ts`.
  { code: 'recurrence_unsupported', status: 422, messageKey: 'foundation.errors.recurrence_unsupported' },
  { code: 'recurrence_invalid', status: 422, messageKey: 'foundation.errors.recurrence_invalid' },
  // Any-discipline spec DD-AD10 (#1503): a daily rule spanning more than 31 days (`MAX_DAILY_SESSIONS`).
  { code: 'daily_too_long', status: 422, messageKey: 'foundation.errors.daily_too_long' },
  { code: 'invalid_transition', status: 409, messageKey: 'foundation.errors.invalid_transition' },
  // Foundation II P-28 (DD-G11): an update or delete of an append-only row (#34).
  { code: 'append_only', status: 409, messageKey: 'foundation.errors.append_only' },
  // S5.2: `authorizeScoped` answers it when an update, delete or action on an existing record carries no lock token
  // (the platform's check skips silently without one, so a client without it would overwrite newer data).
  { code: 'lock_token_required', status: 400, messageKey: 'foundation.errors.lock_token_required' },
  // Foundation III P-29 / P-30 (#71): an audience kind no module provides, an audience over the fan-out cap, and
  // template params that fail the template's schema.
  { code: 'audience_kind_unavailable', status: 422, messageKey: 'foundation.errors.audience_kind_unavailable' },
  { code: 'audience_too_large', status: 422, messageKey: 'foundation.errors.audience_too_large' },
  { code: 'dispatch_params_invalid', status: 422, messageKey: 'foundation.errors.dispatch_params_invalid' },
  // #76: `authorizeScoped` and `assertInScope` answer it instead of `scope_denied` when the session scope holds no
  // grant beyond `self_user` — the account is not linked to a person of this club (`lib/scope-denial.ts`).
  { code: 'scope_unlinked', status: 403, messageKey: 'foundation.errors.scope_unlinked' },
  // Phase C P-10 (#157): `TokenLinkService.peek` and `redeem` refuse an expired link and a spent single-use link.
  { code: 'token_link_expired', status: 410, messageKey: 'foundation.errors.token_link_expired' },
  { code: 'token_link_used', status: 410, messageKey: 'foundation.errors.token_link_used' },
  // Social sign-in (#566, spec *API, Command, and Error Contracts*): a provider without a client id, the state store
  // unreachable on `start` (fail closed), a second link of the same provider for the same user, and removing the last
  // sign-in method. The callback's failures are redirects with fingerprints, not codes.
  { code: 'identity_provider_disabled', status: 404, messageKey: 'foundation.errors.identity_provider_disabled' },
  { code: 'identity_unavailable', status: 503, messageKey: 'foundation.errors.identity_unavailable' },
  { code: 'identity_already_linked', status: 409, messageKey: 'foundation.errors.identity_already_linked' },
  { code: 'identity_last_method', status: 409, messageKey: 'foundation.errors.identity_last_method' },
  // Enterprise package spec DD-E06, DD-E07 (#649): `enterpriseFeatures` answers them for an Enterprise feature no
  // installed licence key enables for the tenant (404, like an unknown route) and for a write while the tenant's key
  // expired past its grace period (409; reads keep working).
  { code: 'enterprise_feature_disabled', status: 404, messageKey: 'foundation.errors.enterprise_feature_disabled' },
  { code: 'enterprise_feature_read_only', status: 409, messageKey: 'foundation.errors.enterprise_feature_read_only' },
  // Key-store spec DD-K12 (#740): with `VEREINO_KEY_STORE=vault`, a write of encrypted fields while no data-encryption
  // key is reachable (Vault down, sealed, or the app token refused) is refused instead of stored in plaintext.
  { code: 'key_store_unavailable', status: 503, messageKey: 'foundation.errors.key_store_unavailable' },
  // Many-clubs spec DD-M10 (#633): one running import per club; a second one answers at once instead of waiting.
  { code: 'import_running', status: 409, messageKey: 'foundation.errors.import_running' },
  // The Vereino password check (#779, spec 2026-11-26-vereino-password-check): a new password that breaks one of its
  // rules (`lib/password-check.ts`), answered by the `auth` command interceptor and the reset-confirm route.
  { code: 'password_whitespace', status: 422, messageKey: 'foundation.errors.password_whitespace' },
  { code: 'password_too_long', status: 422, messageKey: 'foundation.errors.password_too_long' },
  { code: 'password_policy', status: 422, messageKey: 'foundation.errors.password_policy' },
  { code: 'password_too_common', status: 422, messageKey: 'foundation.errors.password_too_common' },
  { code: 'password_context_word', status: 422, messageKey: 'foundation.errors.password_context_word' },
  // Staff second factor (#736, spec *API, Command, and Error Contracts*): the sign-in gate, the completion routes and
  // the reset. The login page shows `error`, so each carries a whole sentence.
  { code: 'second_factor_use_google', status: 403, messageKey: 'foundation.errors.second_factor_use_google' },
  { code: 'second_factor_unavailable', status: 503, messageKey: 'foundation.errors.second_factor_unavailable' },
  {
    code: 'second_factor_challenges_limited',
    status: 429,
    messageKey: 'foundation.errors.second_factor_challenges_limited',
  },
  // #1055 (DD-2F05): ten wrong codes for one account in a rolling 24 hours; carries `retryAt`.
  {
    code: 'second_factor_failures_limited',
    status: 429,
    messageKey: 'foundation.errors.second_factor_failures_limited',
  },
  { code: 'second_factor_code_invalid', status: 400, messageKey: 'foundation.errors.second_factor_code_invalid' },
  {
    code: 'second_factor_challenge_expired',
    status: 401,
    messageKey: 'foundation.errors.second_factor_challenge_expired',
  },
  { code: 'second_factor_resend_limited', status: 429, messageKey: 'foundation.errors.second_factor_resend_limited' },
  { code: 'second_factor_reset_self', status: 403, messageKey: 'foundation.errors.second_factor_reset_self' },
  // Phase 2 (#841, DD-2F07): the plain unlink of a required person's Google link; it goes through the reset.
  { code: 'second_factor_reset_required', status: 409, messageKey: 'foundation.errors.second_factor_reset_required' },
  // ENG-Q-12 (#737): an own login e-mail change outside `PUT /api/foundation/profile/email` (the command interceptor
  // `foundation.email-change-confirmation`), and a wrong current password on that route.
  {
    code: 'email_change_confirmation_required',
    status: 403,
    messageKey: 'foundation.errors.email_change_confirmation_required',
  },
  { code: 'current_password_invalid', status: 400, messageKey: 'foundation.errors.current_password_invalid' },
  // #1329: a security e-mail link requested from a host that is neither the instance's address, an allowed origin
  // nor the club's own address (`services/accounts.ts`); the platform's own error would answer 500.
  { code: 'origin_rejected', status: 403, messageKey: 'foundation.errors.origin_rejected' },
] as const satisfies ErrorCodeTable

export type FoundationErrorCode = (typeof errorCodes)[number]['code']
