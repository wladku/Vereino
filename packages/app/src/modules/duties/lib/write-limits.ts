// The per-user limit on the duties writes (volunteer duty spec *Abuse and failure*: "write rate limit per user as lifts'
// `write-limits`"; #1126). Every sign-up, withdrawal and slot write of one account counts against one budget. Pure:
// `api/shared.ts` counts it through the foundation limiter (`enforceSessionlessLimits`), which fails open.
import type { SessionlessLimit } from '@/modules/foundation'

/** 30 writes per minute per user: the standard write limit of the Vereino limiters. */
export const DUTIES_WRITES_PER_USER = { points: 30, duration: 60, keyPrefix: 'duties_write_user' } as const

/** The limit of one duties write, counted per tenant and user (ids only). */
export function dutiesWriteLimit(input: { tenantId: string; userId: string }): SessionlessLimit {
  return { config: { ...DUTIES_WRITES_PER_USER }, key: `${input.tenantId}:${input.userId}` }
}

/** The whole seconds of a `Retry-After` header, at least 1; 1 when the header is missing or unreadable. */
export function retryAfterFromHeader(header: string | null): number {
  const seconds = Number(header)
  return Number.isFinite(seconds) && seconds >= 1 ? Math.ceil(seconds) : 1
}
