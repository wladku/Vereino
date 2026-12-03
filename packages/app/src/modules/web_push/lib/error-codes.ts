// Error codes owned by `web_push` (engineering standards S6.7; web push spec *API, Command, and Error Contracts*;
// #1123). Thrown through `api/errors.ts`. A stale `updatedAt` on preferences answers 409 `push_preferences_conflict`.
import type { ErrorCodeTable } from '@vereino/core'

export const errorCodes = [
  // A malformed subscription: keys of the wrong length or encoding.
  { code: 'invalid_subscription', status: 400, messageKey: 'web_push.errors.invalid_subscription' },
  // DD-WP06: an endpoint outside the push-service allow-list.
  { code: 'endpoint_not_allowed', status: 400, messageKey: 'web_push.errors.endpoint_not_allowed' },
  { code: 'invalid_preferences', status: 400, messageKey: 'web_push.errors.invalid_preferences' },
  // Another person's device, an unknown id or one of another club: like an unknown id (D-034).
  { code: 'subscription_not_found', status: 404, messageKey: 'web_push.errors.subscription_not_found' },
  { code: 'delivery_not_found', status: 404, messageKey: 'web_push.errors.delivery_not_found' },
  // REQ-WP11: push is off on this instance or its keys are missing.
  { code: 'push_unavailable', status: 409, messageKey: 'web_push.errors.push_unavailable' },
  { code: 'push_preferences_conflict', status: 409, messageKey: 'web_push.errors.push_preferences_conflict' },
  // One test push per minute per user.
  { code: 'test_rate_limited', status: 429, messageKey: 'web_push.errors.test_rate_limited' },
] as const satisfies ErrorCodeTable

export type WebPushErrorCode = (typeof errorCodes)[number]['code']
