// The per-club jobs of `activities` (many-clubs spec DD-M04: each module declares its jobs; #629), registered with the
// foundation's club job sweep from `di.ts`. Times are local to the club (club spec *Events, Jobs* rows; REQ-017;
// parity spec REQ-A14; engineering standards S9.5).
import type { ClubJobDeclaration } from '@/modules/foundation'

export const ACTIVITIES_CLUB_JOBS: readonly ClubJobDeclaration[] = [
  {
    key: 'activities:generate-occurrences',
    schedule: { dailyAt: '03:00' },
    description: 'Extend every active series to the 16-week horizon.',
  },
  {
    key: 'activities:expire-guardian-confirmations',
    schedule: { everyMinutes: 15 },
    description: 'Apply the policy default to guardian confirmations past their time limit.',
  },
  {
    key: 'activities:send-declaration-reminders',
    schedule: { dailyAt: '18:00' },
    description: 'E-mail a personal declaration link for the undeclared sessions of the next day.',
  },
  {
    key: 'activities:warn-unassigned-sessions',
    schedule: { everyMinutes: 15 },
    description: 'Warn the coordinators and the group leaders two hours before a session without a coach.',
  },
  {
    key: 'activities:cover-requests',
    schedule: { everyMinutes: 15 },
    description:
      'Settle cover requests two hours before their session (confirm an accepted one, turn an open one into a reported absence) and tell the coordinators about requests still open 24 hours before.',
  },
  {
    key: 'activities:szsp-planning-reminders',
    schedule: { dailyAt: '08:00' },
    description:
      'Remind the coaches and coordinators of a PZPN-certified school about sessions not yet planned in SZSP.',
  },
  {
    key: 'activities:szsp-deadline-reminders',
    schedule: { everyMinutes: 60 },
    description:
      'Remind the coaches and coordinators of a PZPN-certified school 24 hours before SZSP locks a session’s attendance, and (bronze and up) about sessions without an outline before SZSP’s outline deadline.',
  },
  {
    key: 'activities:purge-declaration-links',
    schedule: { everyMinutes: 24 * 60 },
    description: 'Delete the declaration links that expired 30 days ago.',
  },
  {
    key: 'activities:absence-notices-daily',
    schedule: { dailyAt: '08:00' },
    description:
      'Re-apply open absence notices, ask reporters whether the person is back on the expected return date (then weekly), and clear the category and note 30 days after a notice ended.',
  },
  {
    key: 'activities:release-picture-files',
    schedule: { dailyAt: '04:30' },
    description: 'Release again the stored files of deleted pictures whose release failed.',
  },
  {
    key: 'activities:monthly-coach-summary',
    schedule: { dailyAt: '07:00' },
    description:
      'From the 2nd of a month, send the administrators, coordinators and coaches the previous month’s coach summary, once.',
  },
]
