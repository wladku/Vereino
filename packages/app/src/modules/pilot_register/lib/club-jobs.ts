// The per-club job of `pilot_register` (many-clubs spec DD-M04; pilot register spec DD-PR05, REQ-PR08, REQ-PR11; #995),
// registered with the foundation's club job sweep from `di.ts`. Daily and idempotent (the engine has no monthly kind):
// it moves the status (`pilot` → `deciding` → `no_decision`) and sends a due reminder once. Phase 2 (#994) adds the
// monthly snapshot as the first step of the same job.
import type { ClubJobDeclaration } from '@/modules/foundation'

export const PILOT_REGISTER_DAILY_JOB = 'pilot_register:daily'

export const PILOT_REGISTER_CLUB_JOBS: readonly ClubJobDeclaration[] = [
  {
    key: PILOT_REGISTER_DAILY_JOB,
    schedule: { dailyAt: '02:30' },
    description:
      "Move the club's pilot to deciding or no decision and send the reminders 30 and 7 days before its end.",
  },
]
