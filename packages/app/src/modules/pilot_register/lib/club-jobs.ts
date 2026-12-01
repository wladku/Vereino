// The per-club job of `pilot_register` (pilot register spec *Proposed Solution* 5, DD-PR05; #994), declared with the
// foundation's club job sweep from `di.ts`. The club-jobs engine has no monthly kind, so the job runs daily and is
// idempotent: it stores the previous month's count when that snapshot is missing, so a missed day catches up the next.
// Phase 3 adds the status moves and reminders to the same job.
import type { ClubJobDeclaration } from '@/modules/foundation'

export const PILOT_REGISTER_DAILY_JOB = 'pilot_register:daily'

export const PILOT_REGISTER_CLUB_JOBS: readonly ClubJobDeclaration[] = [
  {
    key: PILOT_REGISTER_DAILY_JOB,
    schedule: { dailyAt: '02:30' },
    description: "Store the previous month's count of active players and its size tier for a counted pilot club.",
  },
]
