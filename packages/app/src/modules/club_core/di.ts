import { asFunction, asValue } from 'awilix'
import type { EntityManager } from '@mikro-orm/postgresql'
import { createRequestContainer, type AppContainer } from '@open-mercato/shared/lib/di/container'
import { createClubCoreClubList } from './services/club-list'
import { createClubCoreContracts } from './services/contracts'
import { CLUB_CORE_DATA_EXPORT_CONTRIBUTOR, dataExportContribution } from './services/data-export-contribution'
import { CLUB_CORE_DEPARTURE_CONTRIBUTOR, departureContribution } from './services/departure-contribution'
import { createClubCoreDirectory } from './services/directory'
import { createClubCorePlacesService } from './services/places'
import { createClubCorePublicSite } from './services/public-site'
import { createClubCoreSettingsService } from './services/settings'
import { CLUB_CORE_VOCABULARY, createClubCoreVocabulary } from './services/vocabulary'
import { registerClubDataContributor } from '@/modules/foundation'
import { registerPilotSeedContributor } from '@/modules/foundation'
import { clubCorePilotSeedContributor } from './services/pilot-seed-contributor'
import { CLUB_CORE_CLUB_TABLES } from './lib/club-tables'
import { registerNotificationTypes } from '@open-mercato/core/modules/notifications/lib/notification-type-registry'
import { registerEmailTemplate } from '@/modules/foundation'
import {
  accessEnding,
  accessPaymentOverdue,
  accessRestricted,
  legacyAccessEnding,
  legacyAccessRestricted,
} from './emails/templates'
import notificationTypes from './notifications'
import { CLUB_CORE_ACCESS_STATE, createClubCoreAccessState } from './services/access-state'
import {
  ACCOUNT_LINKS_CLUB_ACCESS,
  createAccountLinksClubAccess,
  createPublicIntakeGuard,
  restrictedApiRefusal,
  type ApiRequestGuard,
} from './services/access-guards'
import { restrictionsActive } from './lib/access-state'
import { PUBLIC_INTAKE_SERVICE } from '@/modules/foundation'
import { clubMilestonesToken, clubStartStepsToken, installFrameAncestorsResolver } from '@vereino/core'
import { clubCoreMilestonesContributor } from './services/milestones-contributor'
import { clubCoreStartStepsContributor } from './services/start-steps-contributor'
import { frameAncestorsOfRequest } from './services/frameable-routes'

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
 * DI token of the club access state read (club access state spec REQ-AS02, REQ-AS04, #1529): `viewOf(club, now?)`, the
 * club administrator's view of the own club's access state, or null without one; `restrictionsActive()`,
 * `restrictedClubOf(tenantId)` and `holdsClubAdmin(club, userId)` for the guards. Set only through the command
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

/**
 * DI token of the vocabulary (section vocabulary spec REQ-SV02…SV04, #1680): `ofSection(scope, sectionId)`,
 * `ofClub(scope)`, `ofPerson(scope, personId, role)` and `mapFor(scope, viewer)` — the words for people (`VocabularyId`
 * of `@vereino/core`) of a section, the club and a person's role, read in the caller's scope only. The sections of a
 * person's groups come from the optional `groups.personSections` contract.
 */
export { CLUB_CORE_VOCABULARY }

export { PUBLIC_BLOCK_PROVIDER_TOKENS } from './services/public-blocks'

export function register(container: AppContainer) {
  // The per-route framing seam (#1895): the resolver `src/proxy.ts` asks, through `@vereino/core`'s global slot, which
  // origins may frame an `/embed` page. Installed here because the proxy runs before bootstrap and cannot read the
  // module registry; this runs with every request container this bundle builds (`GET /api/healthz` builds one before a
  // deployment takes traffic). Until then, and for every request no `clubCore.frameableRoute.<id>` covers, `/embed`
  // keeps `SAMEORIGIN`.
  installFrameAncestorsResolver((request) => frameAncestorsOfRequest(request, createRequestContainer))
  registerClubDataContributor(container, 'club_core', CLUB_CORE_CLUB_TABLES)
  // `club_core.pilotSeed.club_core` (pilot club seed spec PL-D04, #968): the club's display data, place and section.
  registerPilotSeedContributor(container, clubCorePilotSeedContributor)
  // The club access state's notices to the club administrators (#1529), with the old ids of the same notices kept
  // registered for stored notifications and dispatches enqueued before the switch-over (DD-AS08).
  registerNotificationTypes(notificationTypes)
  registerEmailTemplate(container, accessEnding)
  registerEmailTemplate(container, accessRestricted)
  registerEmailTemplate(container, accessPaymentOverdue)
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
    // The request container is passed in, so the optional `groups.personSections` is found with `hasRegistration`.
    [CLUB_CORE_VOCABULARY]: asFunction((cradle: { em: EntityManager }) =>
      createClubCoreVocabulary(() => cradle.em, container),
    )
      .scoped()
      .proxy(),
    [CLUB_CORE_ACCESS_STATE]: asFunction(() => createClubCoreAccessState(container)).scoped(),
    // `clubStartSteps.club_core` (club start checklist spec DD-CS02; #1843): the settings, structure and club page steps
    // of the "Start of the club" widget, which the route `GET /api/club_core/start-checklist` reads with
    // `hasRegistration`. Booleans only; stateless, in the caller's `em`.
    [clubStartStepsToken('club_core')]: asValue(clubCoreStartStepsContributor),
    // `clubMilestones.club_core` (#1950): the club's creation time, for a consumer that reads it with `hasRegistration`.
    // The instant only; stateless, in the caller's `em`.
    [clubMilestonesToken('club_core')]: asValue(clubCoreMilestonesContributor),
    // `account_links.clubAccess` (#1262, moved from the pilot register and renamed in #1529): the club access rule for a
    // linked club, which `account_links` reads with `hasRegistration`; inert while restrictions are off.
    [ACCOUNT_LINKS_CLUB_ACCESS]: asFunction(() => createAccountLinksClubAccess(container)).scoped(),
  })
  // The club access state's guards (#1529, moved from the pilot register; REQ-PR12, #1027, #1233), registered only while
  // restrictions are active (`VEREINO_PILOT_LAPSE_RULE=on` on an instance that may act): the API request guard, which
  // refuses the users without `club_admin` of a restricted club (403 `club_access_lapsed`), and the optional service
  // `clubCore.publicIntake`, which the sessionless public intakes call to refuse such a club (403 `club_unavailable`).
  // The command interceptor and the page middleware are discovered from `commands/interceptors.ts` and
  // `backend|frontend/middleware.ts` and read nothing while restrictions are off.
  if (restrictionsActive(process.env)) {
    const guard: ApiRequestGuard = (call) =>
      restrictedApiRefusal({ auth: call.auth, pathname: call.pathname, container })
    container.register({
      apiRequestGuard: asValue(guard),
      [PUBLIC_INTAKE_SERVICE]: asValue(createPublicIntakeGuard(container)),
    })
  }
}
