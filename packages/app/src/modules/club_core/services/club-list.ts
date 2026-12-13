// The club list of the instance, registered in DI as `clubCoreClubList` (#1537, D-063 point 2; approved by the owner
// on the issue, 2026-12-13): `listClubs(caller)` returns every live club with its tenant, organization, public slug and
// club settings id, for callers that legitimately work across clubs, so they need no system-scope reads of other
// modules' tables. Read-only; ids and slugs only. It answers a shell caller, or a tenant that holds no club (the
// library or operator tenant); a tenant that holds a club, or a malformed caller, is refused with `club_list_refused`
// before anything is listed. An approved cross-club lookup of `AGENTS.md`.
import type { EntityManager } from '@mikro-orm/postgresql'
import { clubCoreErrors } from '../api/errors'
import { listLiveClubs, tenantHoldsClub } from '../data/queries'
import { checkedClubListCaller, toClubListEntries, type ClubListEntry } from '../lib/club-list'

export type ClubCoreClubList = {
  /** Every live club of the instance; refused (403 `club_list_refused`) for a club's tenant or a malformed caller. */
  listClubs(caller: unknown): Promise<ClubListEntry[]>
}

export function createClubCoreClubList(getEm: () => EntityManager): ClubCoreClubList {
  return {
    async listClubs(caller) {
      const checked = checkedClubListCaller(caller)
      if (!checked) return await clubCoreErrors.throw('club_list_refused')
      const em = getEm()
      if (checked.kind === 'tenant' && (await tenantHoldsClub(em, checked.tenantId))) {
        return await clubCoreErrors.throw('club_list_refused')
      }
      return toClubListEntries(await listLiveClubs(em))
    },
  }
}
