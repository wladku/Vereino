// The per-club job of `pilot_register` (pilot register spec *Proposed Solution* 5, DD-PR05, REQ-PR08, REQ-PR11; #994,
// #995), declared with the foundation's club job sweep from `di.ts`. The club-jobs engine has no monthly kind, so the
// job runs daily and is idempotent: it stores the previous month's count when that snapshot is missing (a missed day
// catches up the next), then moves the status (`pilot` → `deciding` → `no_decision`) and sends a due reminder once;
// with the operator's lapse switch on (phase 4, #1027) it also moves an undecided club through the lapse stages.
import type { ClubJobDeclaration } from '@/modules/foundation'

export const PILOT_REGISTER_DAILY_JOB = 'pilot_register:daily'

export const PILOT_REGISTER_CLUB_JOBS: readonly ClubJobDeclaration[] = [
  {
    key: PILOT_REGISTER_DAILY_JOB,
    schedule: { dailyAt: '02:30' },
    description:
      "Store the previous month's count of active players and its size tier, move the club's pilot to deciding or no decision and send the reminders 30 and 7 days before its end.",
  },
]
