// The per-user limit on the lifts writes (parent lifts spec *Security → Abuse and failure modes*: "rate limit per user
// on writes"; #942). Every offer, request, proposal, acceptance, withdrawal and notice acknowledgement of one account
// counts against one budget, so a single account cannot flood a session's circle. Pure: `api/shared.ts` counts it
// through the foundation limiter (`enforceSessionlessLimits`), which fails open as the platform limiter does.
import type { SessionlessLimit } from '@/modules/foundation'

/** 30 writes per minute per user: the standard write limit of the Vereino limiters (foundation `TOKEN_WRITE_LIMIT`). */
export const LIFTS_WRITES_PER_USER = { points: 30, duration: 60, keyPrefix: 'lifts_write_user' } as const

/** The limit of one lifts write, counted per tenant and user (ids only, no personal data in the key). */
export function liftsWriteLimit(input: { tenantId: string; userId: string }): SessionlessLimit {
  return { config: { ...LIFTS_WRITES_PER_USER }, key: `${input.tenantId}:${input.userId}` }
}

/** The whole seconds of a `Retry-After` header, at least 1; 1 when the header is missing or unreadable. */
export function retryAfterFromHeader(header: string | null): number {
  const seconds = Number(header)
  return Number.isFinite(seconds) && seconds >= 1 ? Math.ceil(seconds) : 1
}
