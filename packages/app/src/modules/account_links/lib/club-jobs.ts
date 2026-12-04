// The per-club job of `account_links` (many-clubs spec DD-M04: each module declares its jobs; guardian account spec
// *Events, Jobs*; #1139), registered with the foundation's club job sweep from `di.ts`.
import type { ClubJobDeclaration } from '@/modules/foundation'

export const ACCOUNT_LINKS_CLUB_JOBS: readonly ClubJobDeclaration[] = [
  {
    key: 'account_links:cleanup',
    schedule: { dailyAt: '04:30' },
    description:
      'Delete link codes used or expired 24 hours ago and the account links of closed accounts; retry pending password syncs.',
  },
]
