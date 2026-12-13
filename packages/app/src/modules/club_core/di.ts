import { asFunction, asValue } from 'awilix'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AppContainer } from '@open-mercato/shared/lib/di/container'
import { createClubCoreClubList } from './services/club-list'
import { createClubCoreContracts } from './services/contracts'
import { CLUB_CORE_DATA_EXPORT_CONTRIBUTOR, dataExportContribution } from './services/data-export-contribution'
import { CLUB_CORE_DEPARTURE_CONTRIBUTOR, departureContribution } from './services/departure-contribution'
import { createClubCoreDirectory } from './services/directory'
import { createClubCorePlacesService } from './services/places'
import { createClubCorePublicSite } from './services/public-site'
import { createClubCoreSettingsService } from './services/settings'
import { registerClubDataContributor } from '@/modules/foundation'
import { registerPilotSeedContributor } from '@/modules/foundation'
import { clubCorePilotSeedContributor } from './services/pilot-seed-contributor'
import { CLUB_CORE_CLUB_TABLES } from './lib/club-tables'
import { registerNotificationTypes } from '@open-mercato/core/modules/notifications/lib/notification-type-registry'
import { registerEmailTemplate } from '@/modules/foundation'
import { accessEnding, accessRestricted, legacyAccessEnding, legacyAccessRestricted } from './emails/templates'
import notificationTypes from './notifications'
import { CLUB_CORE_ACCESS_STATE, createClubCoreAccessState } from './services/access-state'

/** DI token of the club settings service (foundation spec DD-F16): `get({ tenantId, organizationId })`. */
export const CLUB_CORE_SETTINGS_SERVICE = 'clubCoreSettings' as const

/**
 * DI token of the places service (club spec glossary *Place*): `assertBookableLeaf(scope, placeId, em?)`, called by
 * the session and booking commands of phases 2 and 5, and `openingHours(scope, placeIds, em?)`, the inherited opening
 * hours `facilities` checks zone rules and bookings against (facilities spec DD-41).
 */
export const CLUB_CORE_PLACES_SERVICE = 'clubCorePlaces' as const

/**
 * DI token of the directory (#30, #31): `findSections`, `findInstitutions`, `findPlaces` (scope, ids, em?) — the live
 * sections, institutions and places of a club by id — and `placeFamily(scope, placeId, em?)`, a place with its
 * ancestors and descendants, for `groups` and `activities`.
 */
export const CLUB_CORE_DIRECTORY = 'clubCoreDirectory' as const

/**
 * DI token of the sessionless public pages (club spec DD-28, DD-35; #29): `clubPage`, `sectionPage`, `clubLogo`,
 * `sectionLogo`, `material` by public slug. The only Vereino service allowed the system-scope slug lookup (AGENTS.md
 * exception); it reads the optional block providers of `services/public-blocks.ts` with `hasRegistration`.
 */
export const CLUB_CORE_PUBLIC_SITE = 'clubCorePublicSite' as const

/**
 * DI token of the contracts read side (#96): `settlement(scope)` — the club's coach settlement model and currency — and
 * `coachContracts(scope, personIds, from, to)`, the coach contracts with their rates, for the coach units report — and
 * `facilityAgreement(scope, institutionId, on, em?)`, the rental terms of the management agreement with a place's owner
 * in force on a day, for `facilities` (#284).
 */
export const CLUB_CORE_CONTRACTS = 'clubCoreContracts' as const

/**
 * DI token of the club access state read (club access state spec REQ-AS02, #1529): `viewOf(club, now?)`, the club
 * administrator's view of the own club's access state, or null without one. Set only through the command
 * `club_core.access_state.set`.
 */
export { CLUB_CORE_ACCESS_STATE }

/**
 * DI token of the club list of the instance (#1537, D-063 point 2): `listClubs(caller)` — every live club's tenant,
 * organization, public slug and club settings id, for callers that work across clubs. `caller` is `{ kind: 'shell' }`
 * (shell-only code) or `{ kind: 'tenant', tenantId }` (the caller's own tenant); a tenant that holds a club is refused
 * with 403 `club_list_refused`. Types in `lib/club-list.ts`.
 */
export const CLUB_CORE_CLUB_LIST = 'clubCoreClubList' as const

export { PUBLIC_BLOCK_PROVIDER_TOKENS } from './services/public-blocks'

export function register(container: AppContainer) {
  registerClubDataContributor(container, 'club_core', CLUB_CORE_CLUB_TABLES)
  // `club_core.pilotSeed.club_core` (pilot club seed spec PL-D04, #968): the club's display data, place and section.
  registerPilotSeedContributor(container, clubCorePilotSeedContributor)
  // The club access state's notices to the club administrators (#1529), with the old ids of the same notices kept
  // registered for stored notifications and dispatches enqueued before the switch-over (DD-AS08).
  registerNotificationTypes(notificationTypes)
  registerEmailTemplate(container, accessEnding)
  registerEmailTemplate(container, accessRestricted)
  registerEmailTemplate(container, legacyAccessEnding)
  registerEmailTemplate(container, legacyAccessRestricted)
  container.register({
    // `.proxy()` resolves `em` by property name, which survives bundler renaming under CLASSIC injection.
    [CLUB_CORE_SETTINGS_SERVICE]: asFunction((cradle: { em: EntityManager }) =>
      createClubCoreSettingsService(() => cradle.em),
    )
      .scoped()
      .proxy(),
    [CLUB_CORE_PLACES_SERVICE]: asFunction((cradle: { em: EntityManager }) =>
      createClubCorePlacesService(() => cradle.em),
    )
      .scoped()
      .proxy(),
    [CLUB_CORE_DIRECTORY]: asFunction((cradle: { em: EntityManager }) => createClubCoreDirectory(() => cradle.em))
      .scoped()
      .proxy(),
    [CLUB_CORE_CLUB_LIST]: asFunction((cradle: { em: EntityManager }) => createClubCoreClubList(() => cradle.em))
      .scoped()
      .proxy(),
    [CLUB_CORE_CONTRACTS]: asFunction((cradle: { em: EntityManager }) => createClubCoreContracts(() => cradle.em))
      .scoped()
      .proxy(),
    // `people.departure.club_core` (people life-cycle spec REQ-L04, #307): the departure contributor `people` reads with
    // `hasRegistration` — a leaving person's contracts end on the last day, with the undo and the contract events after
    // the commit. Stateless: the caller's EntityManager, inside the departure's transaction.
    [CLUB_CORE_DEPARTURE_CONTRIBUTOR]: asValue(departureContribution),
    // `people.dataExport.club_core` (person data export spec DD-X01, #527): the subject's contracts for the art. 15/20
    // file, which `people` reads with `hasRegistration`. Stateless: the caller's EntityManager.
    [CLUB_CORE_DATA_EXPORT_CONTRIBUTOR]: asValue(dataExportContribution),
    // The request container is passed in, so the optional block providers are found with `hasRegistration`.
    [CLUB_CORE_PUBLIC_SITE]: asFunction((cradle: { em: EntityManager }) =>
      createClubCorePublicSite(() => cradle.em, container),
    )
      .scoped()
      .proxy(),
    [CLUB_CORE_ACCESS_STATE]: asFunction(() => createClubCoreAccessState(container)).scoped(),
  })
}
