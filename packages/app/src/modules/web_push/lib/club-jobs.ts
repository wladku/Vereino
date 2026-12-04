// The per-club jobs of `web_push` (many-clubs spec DD-M04; web push spec DD-WP07, REQ-WP06, REQ-WP10, REQ-WP13;
// #1123), registered with the foundation's club job sweep from `di.ts`: the sweep sends the rows that waited for quiet
// hours or a retry; the cleanup deletes dead and stale subscriptions and settled rows older than 30 days.
import type { ClubJobDeclaration } from '@/modules/foundation'

export const WEB_PUSH_SWEEP_JOB = 'web_push:sweep'
export const WEB_PUSH_CLEANUP_JOB = 'web_push:cleanup'

export const WEB_PUSH_CLUB_JOBS: readonly ClubJobDeclaration[] = [
  {
    key: WEB_PUSH_SWEEP_JOB,
    schedule: { everyMinutes: 5 },
    description: 'Send the pushes that waited for the end of quiet hours or for a retry.',
  },
  {
    key: WEB_PUSH_CLEANUP_JOB,
    schedule: { dailyAt: '03:40' },
    description: 'Delete dead and unconfirmed push subscriptions and settled push rows older than 30 days.',
  },
]
