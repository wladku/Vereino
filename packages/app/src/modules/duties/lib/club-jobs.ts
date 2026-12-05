// The per-club job of `duties` (many-clubs spec DD-M04; volunteer duty spec REQ-VD08, REQ-VD01, REQ-VD07; #1126),
// registered with the foundation's club job sweep from `di.ts`: deletes the slots and sign-ups of slots that ended more
// than 13 months ago (Q-VD05), repeats the "duties off" reconciliation and checks every open slot against its session,
// so a missed cancellation or move heals within a day.
import type { ClubJobDeclaration } from '@/modules/foundation'

export const DUTIES_DAILY_JOB = 'duties:daily'
/** Phase 3 (REQ-VD12, REQ-VD13; #1128): reminders and the "still unfilled" notice every 15 minutes (VD-D05). */
export const DUTIES_TICK_JOB = 'duties:tick'
/** What the tick runs, in order (phase 4, #1129: unanswered assignments expire before the reminders). */
export const DUTIES_TICK_COMMANDS = ['duties.expire_assignments', 'duties.send_reminders'] as const

export const DUTIES_CLUB_JOBS: readonly ClubJobDeclaration[] = [
  {
    key: DUTIES_DAILY_JOB,
    schedule: { dailyAt: '03:50' },
    description:
      'Delete duty slots that ended 13 months ago; close open slots while duties are off; reconcile slots with their sessions.',
  },
  {
    key: DUTIES_TICK_JOB,
    schedule: { everyMinutes: 15 },
    description:
      'End unanswered duty assignments; remind volunteers the day before and 2 hours before their duty; tell coordinators about unfilled slots.',
  },
]
