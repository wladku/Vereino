// The club access rule of a club seen from another, linked club (#1262; owner decision of 2026-12-07, option 1; renamed
// from `club-lapse.ts` in #1529, club access state spec REQ-AS06). The club access state's guards key on the session's
// own tenant, so a linked account would otherwise read a restricted club through "All clubs" and write into it through
// link, merge and unlink, whose commands run in a job context without a user. `account_links` never imports
// `club_core`'s internals: it asks the optional DI hook `account_links.clubAccess`, which `club_core` registers, and each
// question names one club's own scope. Without the hook (or with restrictions off, which the hook checks) nothing is
// refused.
import type { AwilixContainer } from 'awilix'
import type { ClubScope } from '../data/queries'

/** The optional DI token `club_core` registers (`club_core/services/access-guards.ts`). */
export const CLUB_ACCESS_TOKEN = 'account_links.clubAccess'

export type ClubAccessHook = {
  /** True when the club is restricted and its user `userId` holds no `club_admin` there. */
  readRefused(club: ClubScope, userId: string): Promise<boolean>
  /** Throws the read-only error (403 `club_read_only`) when the club is restricted; resolves otherwise. */
  assertWritable(club: ClubScope): Promise<void>
}

function hookOf(container: AwilixContainer): ClubAccessHook | null {
  return container.hasRegistration(CLUB_ACCESS_TOKEN) ? container.resolve<ClubAccessHook>(CLUB_ACCESS_TOKEN) : null
}

/** Whether "All clubs" must answer the club as unavailable to its user without reading anything of it. */
export async function clubReadRefused(container: AwilixContainer, club: ClubScope, userId: string): Promise<boolean> {
  const hook = hookOf(container)
  return hook ? hook.readRefused(club, userId) : false
}

/** Refuses (403 `club_read_only`) a link, merge or unlink that would write into a restricted club. */
export async function assertClubsWritable(container: AwilixContainer, clubs: readonly ClubScope[]): Promise<void> {
  const hook = hookOf(container)
  if (!hook) return
  const seen = new Set<string>()
  for (const club of clubs) {
    if (seen.has(club.tenantId)) continue
    seen.add(club.tenantId)
    await hook.assertWritable(club)
  }
}
