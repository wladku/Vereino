import { asFunction, asValue } from 'awilix'
import { registerNotificationTypes } from '@open-mercato/core/modules/notifications/lib/notification-type-registry'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AppContainer } from '@open-mercato/shared/lib/di/container'
import { clubUsageCountsToken } from '@vereino/core'
import {
  OCCUPANCY_PROVIDER_TOKEN,
  declareClubJobs,
  registerEmailTemplate,
  registerClubDataContributor,
} from '@/modules/foundation'
import {
  banRequestTemplate,
  maintenanceDuePlannerTemplate,
  maintenanceDueTemplate,
  rentalCancelledTemplate,
  rentalMovedTemplate,
  rentalSeriesCancelledTemplate,
  rentalSeriesConfirmedTemplate,
  rentalSummaryTemplate,
  requestEmailTemplates,
  rescheduleRenterTemplate,
  rescheduleRentalsTemplate,
  rescheduleTemplate,
} from './emails/templates'
import notificationTypes from './notifications'
import { FACILITIES_DATA_EXPORT_CONTRIBUTOR, createDataExportContribution } from './services/data-export-contribution'
import { FACILITIES_DEPARTURE_CONTRIBUTOR, createDepartureContribution } from './services/departure-contribution'
import { FACILITIES_OCCUPANCY_SERVICE, createOccupancyService } from './services/occupancy'
import { FACILITIES_MAINTAINER_SCOPE_PROVIDER, createMaintainerScopeProvider } from './services/maintenance'
import { createPublicPlacesBlock } from './services/public-schedule'
import { FACILITIES_RENTAL_LINKS, createRentalLinkService } from './services/rental-links'
import { FACILITIES_REQUEST_LINKS, createRequestLinkService } from './services/requests'
import { createFacilitiesUsageContributor } from './services/usage-contributor'
import { FACILITIES_CLUB_JOBS } from './lib/club-jobs'
import { FACILITIES_CLUB_TABLES } from './lib/club-tables'

/** The club page block of the public places (club spec DD-28; #124), read by `club_core` with `hasRegistration`. */
export const FACILITIES_PUBLIC_PLACES = 'facilities.publicPlaces' as const

/**
 * `facilities.occupancyService` (facilities spec DD-25; #122): the rentals and closures that block a place in a window,
 * as blocking intervals. The same service is registered as `vereino.occupancyProvider` (DD-20, foundation II P-26), which the `activities` session preview and
 * save resolve with `hasRegistration`, so a new session on a rented or closed slot answers 409
 * `occurrence_place_conflict` with the reason `rental` or `closure`. `facilities.publicPlaces` links the club page to
 * the public places (P-01 → P-03, #124).
 *
 * `facilities.requestLinks` (DD-44, #125): the P-10 single-use link on `facilities_rentals` (1 h) — the single DD-35
 * lookup of the request's token hash. The request e-mail templates (P-31) are registered for every request and job
 * container, so the dispatch worker finds them, and the in-app types are added to the platform's registry.
 *
 * `facilities.rentalLinks` (facilities parity spec DD-R13, #286): the renter's single-use cancellation link in
 * `facilities_rental_links`, valid until the rental starts; with the renter's e-mails (summary, moved, cancelled).
 */
const requestLinkService = createRequestLinkService()
const rentalLinkService = createRentalLinkService()

export function register(container: AppContainer) {
  // The module's per-club jobs, run by the foundation's club job sweep (many-clubs spec DD-M04, #629).
  declareClubJobs(FACILITIES_CLUB_JOBS)
  registerClubDataContributor(container, 'facilities', FACILITIES_CLUB_TABLES)
  registerNotificationTypes(notificationTypes)
  for (const template of requestEmailTemplates) registerEmailTemplate(container, template)
  registerEmailTemplate(container, rentalSummaryTemplate)
  registerEmailTemplate(container, rentalMovedTemplate)
  registerEmailTemplate(container, rentalCancelledTemplate)
  registerEmailTemplate(container, rentalSeriesConfirmedTemplate)
  registerEmailTemplate(container, rentalSeriesCancelledTemplate)
  registerEmailTemplate(container, maintenanceDueTemplate)
  registerEmailTemplate(container, maintenanceDuePlannerTemplate)
  registerEmailTemplate(container, banRequestTemplate)
  registerEmailTemplate(container, rescheduleTemplate)
  registerEmailTemplate(container, rescheduleRentalsTemplate)
  registerEmailTemplate(container, rescheduleRenterTemplate)
  const service = asFunction((cradle: { em: EntityManager }) => createOccupancyService(() => cradle.em))
    .scoped()
    .proxy()
  container.register({
    [FACILITIES_OCCUPANCY_SERVICE]: service,
    [OCCUPANCY_PROVIDER_TOKEN]: service,
    [FACILITIES_PUBLIC_PLACES]: asFunction(() => createPublicPlacesBlock(container)).scoped(),
    [FACILITIES_REQUEST_LINKS]: asValue(requestLinkService),
    [FACILITIES_RENTAL_LINKS]: asValue(rentalLinkService),
    // `people.departure.facilities` (people life-cycle spec REQ-L04, #307): the departure contributor `people` reads
    // with `hasRegistration` — a leaving person's place maintainer rows are removed, with the undo, the maintainer
    // events and the role sync after the commit.
    [FACILITIES_DEPARTURE_CONTRIBUTOR]: asFunction(() => createDepartureContribution(container)).scoped(),
    // `people.dataExport.facilities` (person data export spec DD-X01, #527): the subject's rentals, entry bans,
    // internal bookings, maintainer rows and reported incidents for the art. 15/20 file, staff actions as counts.
    [FACILITIES_DATA_EXPORT_CONTRIBUTOR]: asFunction(() => createDataExportContribution(container)).scoped(),
    // #128 (DD-36): the places a person maintains, read by `people` for the scope grant and the derived role.
    [FACILITIES_MAINTAINER_SCOPE_PROVIDER]: asValue(createMaintainerScopeProvider()),
    // `clubUsageCounts.facilities` (#1951): places and bookings, totals and the day's additions; counts only.
    [clubUsageCountsToken('facilities')]: asFunction(() => createFacilitiesUsageContributor(container)).scoped(),
  })
}
