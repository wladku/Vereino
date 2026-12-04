// The per-club jobs of `open_events` (many-clubs spec DD-M04; open tournaments spec DD-OE13, R27, R28; #1112),
// registered with the foundation's club job sweep from `di.ts`.
import type { ClubJobDeclaration } from '@/modules/foundation'

export const OPEN_EVENTS_CLUB_JOBS: readonly ClubJobDeclaration[] = [
  {
    key: 'open_events:expire-unconfirmed',
    schedule: { everyMinutes: 60 },
    description: 'Delete the entries to open events whose e-mail was not confirmed within 24 hours.',
  },
  {
    key: 'open_events:daily',
    schedule: { dailyAt: '06:40' },
    description:
      'Refresh the club event facts, announce freed places, delete the entries of events that ended 30 days ago and purge dead links.',
  },
]
