// The pilot register's answer to `account_links` about a linked club (#1262; owner decision of 2026-12-07 on the issue,
// option 1). `account_links` reads this optional DI hook (`account_links.clubLapse`) with `hasRegistration` and never
// imports this module. Each question names one club's own scope and reads only the lapse stage of the register row
// whose `club_tenant_id` is that club (the `AGENTS.md` pilot register exception names this caller), plus the club user's
// `club_admin` grant in that club. Inert, like every lapse guard, while the switch is off (`lapseGuardsActive`).
import type { AwilixContainer } from 'awilix'
import { pilotRegisterErrors } from '../api/errors'
import { holdsClubAdmin, lapseGuardsActive, restrictedClubOf } from './lapse'
import type { ClubScope } from './register'

/** The token `account_links` reads (`CLUB_LAPSE_TOKEN` in `account_links/services/club-lapse.ts`). */
export const ACCOUNT_LINKS_CLUB_LAPSE = 'account_links.clubLapse'

export type AccountLinksClubLapse = {
  readRefused(club: ClubScope, userId: string): Promise<boolean>
  assertWritable(club: ClubScope): Promise<void>
}

export function createAccountLinksClubLapse(container: AwilixContainer): AccountLinksClubLapse {
  return {
    // "All clubs" (`GET all/actions`, `all/calendar`): the club's user is refused like the API guard refuses them on
    // the club's own address — restricted club, no `club_admin` there.
    async readRefused(club, userId) {
      if (!lapseGuardsActive()) return false
      const restricted = await restrictedClubOf(container, club.tenantId)
      if (!restricted) return false
      return !(await holdsClubAdmin(container, restricted, userId))
    },
    // Link, merge and unlink: a restricted club takes no write, whoever asks (as `readOnlyRefusal` for a club user).
    async assertWritable(club) {
      if (!lapseGuardsActive()) return
      if (await restrictedClubOf(container, club.tenantId)) await pilotRegisterErrors.throw('club_read_only')
    },
  }
}
