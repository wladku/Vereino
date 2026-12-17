// Shared pieces of the `account_links` routes (guardian account spec *API, Command, and Error Contracts*; #1139).
import { z } from 'zod'
import { VOCABULARY_IDS } from '@vereino/core'
import { accountLinksEnabled } from '../lib/rules'
import { accountLinksErrors } from './errors'

export const errorSchema = z.object({ error: z.string(), code: z.string().optional() }).loose()

export const addressSchema = z.object({
  targetAddress: z.string().describe('The page to open on the other club’s address; it carries a single-use code'),
})

/** Every route answers 404 `account_links_off` while the module is off (`VEREINO_ACCOUNT_LINKS`, a club domain). */
export async function assertEnabled(): Promise<void> {
  if (!accountLinksEnabled(process.env)) await accountLinksErrors.throw('account_links_off')
}

/** A personal answer: never kept by any cache. */
export function noStore(response: Response): Response {
  response.headers.set('Cache-Control', 'no-store')
  return response
}

/** The JSON body of a request, or `{}` when it is not JSON. */
export async function jsonBody(request: Request): Promise<Record<string, unknown>> {
  const body: unknown = await request.json().catch(() => ({}))
  return body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : {}
}

/** The club fields of the "All clubs" answers (#1141): display data only, never an account id. */
export const clubSchema = z.object({
  membershipId: z.uuid(),
  name: z.string(),
  shortName: z.string(),
  accent: z.object({ color: z.string(), foreground: z.string() }).nullable(),
  current: z.boolean().describe('The club of the address the request reached'),
  state: z
    .enum(['ok', 'unavailable'])
    .describe(
      '`unavailable`: this club could not be read now, or it is read-only after its pilot lapsed and the caller is no club administrator there; the others could',
    ),
  vocabulary: z
    .enum(VOCABULARY_IDS)
    .describe('The club’s words for people, read in that club’s own scope (#1683); `sport` for an unavailable club'),
})

export const codeSchema = z.object({ code: z.string().min(1).max(200) })
