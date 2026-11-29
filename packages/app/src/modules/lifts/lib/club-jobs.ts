// The per-club job of `lifts` (many-clubs spec DD-M04; parent lifts spec REQ-LF07, REQ-LF01; #922), registered with the
// foundation's club job sweep from `di.ts`: deletes the rows of sessions that ended more than 30 days ago and repeats
// the "lifts off" reconciliation, so nothing stays open while a club has lifts off.
import type { ClubJobDeclaration } from '@/modules/foundation'

export const LIFTS_DAILY_JOB = 'lifts:daily'

export const LIFTS_CLUB_JOBS: readonly ClubJobDeclaration[] = [
  {
    key: LIFTS_DAILY_JOB,
    schedule: { dailyAt: '03:40' },
    description: 'Delete the lifts of sessions that ended 30 days ago; close what is still open while lifts are off.',
  },
]
