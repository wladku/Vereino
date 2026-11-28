// How the dev warmup (`dev-runtime.mjs`: GET /login, POST /api/auth/login, GET /backend) treats the staff second
// factor (#736, #912). The warmup signs in as the super-admin, who must finish an e-mailed code:
//   - 'challenge': the sign-in answered with a second-factor challenge, so there is no full session; the warmup
//     skips the authenticated /backend step instead of retrying it until it reports "Warmup failed";
//   - 'unavailable': the code e-mail could not be sent (503 `second_factor_unavailable`, a local .env without
//     OM_TEST_MODE=1); retrying cannot help, so the warmup stops at once and names the fix.
// The warmup never reads the code or finishes the second factor itself.

/** @typedef {'challenge' | 'unavailable' | null} SecondFactorWarmup */

/**
 * @param {number} status the HTTP status of POST /api/auth/login
 * @param {unknown} payload its parsed JSON body (or text, or null)
 * @returns {SecondFactorWarmup}
 */
export function secondFactorWarmup(status, payload) {
  if (!payload || typeof payload !== 'object') return null
  const body = /** @type {{ ok?: unknown, secondFactor?: unknown, code?: unknown }} */ (payload)
  if (status === 200 && body.ok === true && body.secondFactor && typeof body.secondFactor === 'object')
    return 'challenge'
  if (body.code === 'second_factor_unavailable') return 'unavailable'
  return null
}

/** The warmup line when the authenticated step is skipped. */
export const SECOND_FACTOR_SKIP_MESSAGE =
  '🔑 Skipped authenticated /backend: the warmup account needs a second-factor code (read it with: yarn dev:mail)'

/** The reason the warmup stops when the code e-mail cannot be sent. */
export const SECOND_FACTOR_UNAVAILABLE_MESSAGE =
  'the sign-in code e-mail could not be sent: set OM_TEST_MODE=1 in packages/app/.env (local runs only), restart yarn dev and read the code with: yarn dev:mail'
