// Where the operator lands after sign-in (#999): the operator scope has no club, so the club landing of `people`
// (`/backend` with the "not linked to a person" notice) and the club dashboard do not apply to it. An account of the
// operator tenant and organization that holds `pilot_register.view` lands on the register instead. Only the platform
// default (`/backend`) is replaced; an explicit redirect the user asked for is kept.
import type { OperatorScope } from './operator-scope'

/** The operator's register list (Operator › Pilots). */
export const PILOTS_HREF = '/backend/operator/pilots'

/** The platform's default answer of a sign-in, the only one this landing replaces. */
const PLATFORM_HOME = '/backend'

export type OperatorLandingInput = {
  /** The redirect the sign-in answered with. */
  readonly redirect: unknown
  /** The tenant and home organization of the session the sign-in issued, or null when unreadable. */
  readonly session: OperatorScope | null
  /** The configured operator scope, or null when the instance has none. */
  readonly operator: OperatorScope | null
}

/** Whether the session belongs to the configured operator tenant and organization (both must match). */
export function isOperatorSession(input: Pick<OperatorLandingInput, 'session' | 'operator'>): boolean {
  const { session, operator } = input
  if (!session || !operator) return false
  return session.tenantId === operator.tenantId && session.organizationId === operator.organizationId
}

/** Whether the landing applies at all: the platform default answer of a session in the operator scope. */
export function operatorLandingApplies(input: OperatorLandingInput): boolean {
  return input.redirect === PLATFORM_HOME && isOperatorSession(input)
}
