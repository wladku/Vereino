// The club deletion's part beyond the club's tenant (guardian account spec BR-GA11, BR-GA4; many clubs spec DD-M09;
// #1139): `club_core delete-club` deletes the club's own rows of `account_links_memberships` with its tables
// (`lib/club-tables.ts`); every account that keeps one row in another club then loses that row too, in the same
// transaction. The dry run counts those rows from the club's rows before anything is deleted.
import type { ClubDeleteBeyondTenant } from '@/modules/foundation'
import { deleteLoneRows, membershipsOfClub } from '../data/queries'
import { rowsToRemove } from './removal'

const TABLE = 'account_links_memberships'

export const accountLinksClubDeletion: ClubDeleteBeyondTenant = {
  module: 'account_links',
  async count(em, scope) {
    const rows = await rowsToRemove(em, await membershipsOfClub(em, scope), { except: scope })
    return rows.length > 0 ? [{ table: TABLE, rows: rows.length }] : []
  },
  async delete(em) {
    const removed = await deleteLoneRows(em)
    return { tables: removed.length > 0 ? [{ table: TABLE, rows: removed.length }] : [] }
  },
}
