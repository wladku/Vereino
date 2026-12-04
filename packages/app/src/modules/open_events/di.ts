import { asValue } from 'awilix'
import type { AppContainer } from '@open-mercato/shared/lib/di/container'
import { registerNotificationTypes } from '@open-mercato/core/modules/notifications/lib/notification-type-registry'
import { declareClubJobs, registerClubDataContributor, registerEmailTemplate } from '@/modules/foundation'
import { OPEN_EVENTS_EMAIL_TEMPLATES } from './emails/templates'
import { OPEN_EVENTS_CLUB_JOBS } from './lib/club-jobs'
import { OPEN_EVENTS_CLUB_TABLES } from './lib/club-tables'
import notificationTypes from './notifications'
import {
  OPEN_EVENTS_CONFIRMATION_LINKS,
  OPEN_EVENTS_ENTRY_LINKS,
  createConfirmationLinks,
  createEntryLinks,
} from './services/links'

/**
 * `open_events` (open tournaments spec phase 1, #1111; phase 2, #1112): the club offboarding contributor of its tables
 * (`club_core export-club` / `delete-club`); the two token-link services of its dedicated link tables
 * (`open_events.confirmationLinks`, `open_events.entryLinks`, DD-OE07) — each lookup scoped to the club of the route's
 * slug; the entrant e-mails (registered for every request and job container, so the dispatch worker finds them) and
 * the organisers' in-app types (also here, because the worker runtime does not load the platform registry); the
 * per-club jobs (DD-OE13).
 */
const confirmationLinks = createConfirmationLinks()
const entryLinks = createEntryLinks()

export function register(container: AppContainer) {
  declareClubJobs(OPEN_EVENTS_CLUB_JOBS)
  registerClubDataContributor(container, 'open_events', OPEN_EVENTS_CLUB_TABLES)
  registerNotificationTypes(notificationTypes)
  for (const template of OPEN_EVENTS_EMAIL_TEMPLATES) registerEmailTemplate(container, template)
  container.register({
    [OPEN_EVENTS_CONFIRMATION_LINKS]: asValue(confirmationLinks),
    [OPEN_EVENTS_ENTRY_LINKS]: asValue(entryLinks),
  })
}
