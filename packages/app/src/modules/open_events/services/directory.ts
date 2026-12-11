// What `open_events` reads of other modules (open tournaments spec *Architecture* → Module boundaries, DD-OE03, BR-OE5,
// DD-OE10; #1111): only through their DI contracts — the club event facts of `activities`, the club settings, the public
// slug lookup and the institutions of `club_core`, the role holders and names of `people`. Every call carries the
// trusted tenant and organization; `open_events` never reads another module's table.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { calendarDateInZone, type CalendarDate } from '@vereino/core'
import type {
  ClubEventFact,
  ClubEventFactsContract,
  ClubEventFactsQuery,
} from '../../activities/services/club-event-facts'
import type { ClubCoreDirectory } from '../../club_core/services/directory'
import type { ClubCorePublicSite } from '../../club_core/services/public-site'
import type { ClubCoreSettingsService } from '../../club_core/services/settings'
import type { PersonDirectory } from '../../people/services/person-directory'

export type OpenEventsScope = { tenantId: string; organizationId: string }

const ACTIVITIES_CLUB_EVENT_FACTS = 'activities.clubEventFacts'
const CLUB_CORE_SETTINGS = 'clubCoreSettings'
const CLUB_CORE_DIRECTORY = 'clubCoreDirectory'
const CLUB_CORE_PUBLIC_SITE = 'clubCorePublicSite'
const PEOPLE_PERSON_DIRECTORY = 'people.personDirectory'

function required(container: AwilixContainer, token: string): AwilixContainer {
  if (!container.hasRegistration(token)) throw new Error('[internal] open_events requires the DI service ' + token)
  return container
}

export function publicSite(container: AwilixContainer): ClubCorePublicSite {
  return required(container, CLUB_CORE_PUBLIC_SITE).resolve<ClubCorePublicSite>(CLUB_CORE_PUBLIC_SITE)
}

/** The club events of `query` in the club (DD-OE03); an event of another club or an unknown one is absent. */
export function clubEventFacts(
  container: AwilixContainer,
  scope: OpenEventsScope,
  query: ClubEventFactsQuery,
  em?: EntityManager,
): Promise<ClubEventFact[]> {
  return required(container, ACTIVITIES_CLUB_EVENT_FACTS)
    .resolve<ClubEventFactsContract>(ACTIVITIES_CLUB_EVENT_FACTS)
    .facts(scope, query, em)
}

/** One club event by id, or null. */
export async function clubEventFact(
  container: AwilixContainer,
  scope: OpenEventsScope,
  id: string,
  em?: EntityManager,
): Promise<ClubEventFact | null> {
  return (await clubEventFacts(container, scope, { ids: [id] }, em)).at(0) ?? null
}

/** The club settings the set-up needs: the time zone, the currency and the club's public contact phone. */
export type OpenEventsClubSettings = {
  timeZone: string
  currency: string
  contactPhone: string | null
  /** The club page's slug and switch, for the full public addresses the set-up shows (#1403). */
  publicSlug: string | null
  pageEnabled: boolean
}

export async function clubSettings(
  container: AwilixContainer,
  scope: OpenEventsScope,
): Promise<OpenEventsClubSettings> {
  const settings = await required(container, CLUB_CORE_SETTINGS)
    .resolve<ClubCoreSettingsService>(CLUB_CORE_SETTINGS)
    .get(scope)
  return {
    timeZone: settings.values.timezone,
    currency: settings.values.currency,
    contactPhone: settings.publicSettings.contactPhone,
    publicSlug: settings.publicSettings.publicSlug || null,
    pageEnabled: settings.publicSettings.publication.enabled,
  }
}

/** Today in the club's zone. */
export function clubToday(settings: Pick<OpenEventsClubSettings, 'timeZone'>, now: Date = new Date()): CalendarDate {
  return calendarDateInZone(now, settings.timeZone)
}

export type OrganiserOption = { personId: string; name: string }

/** DD-OE12: the persons who may be named organisers today — holders of the coach or coordinator role — by name. */
export async function organiserOptions(
  container: AwilixContainer,
  scope: OpenEventsScope,
  today: CalendarDate,
  em?: EntityManager,
): Promise<OrganiserOption[]> {
  const people = required(container, PEOPLE_PERSON_DIRECTORY).resolve<PersonDirectory>(PEOPLE_PERSON_DIRECTORY)
  const [coaches, coordinators] = await Promise.all([
    people.roleHolderIdsOn(scope, 'coach', today, em),
    people.roleHolderIdsOn(scope, 'coordinator', today, em),
  ])
  const ids = [...new Set([...coaches, ...coordinators])]
  const persons = await people.findPersons(scope, ids, em)
  return [...persons.values()]
    .map((person) => ({ personId: person.id, name: `${person.firstName} ${person.lastName}`.trim() }))
    .sort((a, b) => a.name.localeCompare(b.name, 'pl') || a.personId.localeCompare(b.personId))
}

export type PartnerClubOption = { institutionId: string; name: string }

/** DD-OE10: the club's institutions of type `club`, by name. */
export async function partnerClubOptions(
  container: AwilixContainer,
  scope: OpenEventsScope,
  em?: EntityManager,
): Promise<PartnerClubOption[]> {
  const rows = await required(container, CLUB_CORE_DIRECTORY)
    .resolve<ClubCoreDirectory>(CLUB_CORE_DIRECTORY)
    .institutionOptions(scope, undefined, em, 'club')
  return rows.map((row) => ({ institutionId: row.id, name: row.name }))
}

/**
 * BR-OE5, DD-OE12: the user ids of the organisers of an event on `today` — the club administrators, the coordinators of
 * its section (every coordinator for a whole-club event) and the named organisers — for the in-app notices.
 */
export async function organiserUserIds(
  container: AwilixContainer,
  scope: OpenEventsScope,
  event: { sectionId: string | null; organizerPersonIds: readonly string[] },
  today: CalendarDate,
  em?: EntityManager,
): Promise<string[]> {
  const people = required(container, PEOPLE_PERSON_DIRECTORY).resolve<PersonDirectory>(PEOPLE_PERSON_DIRECTORY)
  const [admins, coordinators] = await Promise.all([
    people.roleHolderIdsOn(scope, 'club_admin', today, em),
    event.sectionId
      ? people.sectionCoordinatorIdsOn(scope, event.sectionId, today, em)
      : people.roleHolderIdsOn(scope, 'coordinator', today, em),
  ])
  const personIds = [...new Set([...admins, ...coordinators, ...event.organizerPersonIds])]
  if (personIds.length === 0) return []
  const users = await people.findUserIds(scope, personIds, em)
  return [...new Set(users.values())]
}

/** The club's default language for an entrant's e-mails and its public slug for their links. */
export async function clubMailFacts(
  container: AwilixContainer,
  scope: OpenEventsScope,
): Promise<{ locale: string; publicSlug: string | null; timeZone: string }> {
  const settings = await required(container, CLUB_CORE_SETTINGS)
    .resolve<ClubCoreSettingsService>(CLUB_CORE_SETTINGS)
    .get(scope)
  return {
    locale: settings.values.defaultLocale,
    publicSlug: settings.publicSettings.publicSlug || null,
    timeZone: settings.values.timezone,
  }
}
