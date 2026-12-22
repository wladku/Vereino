// The club's calendar: today's date in the club time zone, from `club_core`'s settings service (foundation spec
// DD-F16; resolved through DI with `hasRegistration`, so `people` degrades to the default zone without `club_core`).
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { clubAccent, type CalendarDate, type ClubAccent } from '@vereino/core'
import type { ClubCoreSettingsService, ClubSettingsSnapshot } from '../../club_core/services/settings'
import { calendarDateInZone } from '../lib/people-rules'

/** DI token of `club_core`'s settings service. */
const CLUB_CORE_SETTINGS_SERVICE = 'clubCoreSettings'

/**
 * The club settings `people` reads: the account age threshold, the default locale, the time zone, the club's short
 * name (club content, shown in the club's language on `/club`), the former participants' retention period (#471) and
 * the days before the one reminder to a family that has not joined (#1848).
 */
export type PeopleClubSettings = Pick<
  ClubSettingsSnapshot['values'],
  | 'ownAccountMinAge'
  | 'defaultLocale'
  | 'timezone'
  | 'shortName'
  | 'formerParticipantRetentionMonths'
  | 'invitationReminderDays'
  | 'liftsEnabled'
  | 'pzpnCertificationLevel'
>

/** The default club zone and age threshold when `club_core` is not enabled (club spec DD-37 defaults). */
const FALLBACK_SETTINGS: PeopleClubSettings = {
  ownAccountMinAge: 16,
  defaultLocale: 'pl',
  timezone: 'Europe/Warsaw',
  shortName: null,
  formerParticipantRetentionMonths: 12,
  invitationReminderDays: 5,
  liftsEnabled: false,
  pzpnCertificationLevel: null,
}

export type ClubScope = { tenantId: string; organizationId: string }

/**
 * The club's effective settings (`club_core`), or the defaults when the module is absent; read with `em` when given
 * (the caller's transaction, #728), otherwise on a fork of the root EntityManager.
 */
export async function clubSettings(
  container: AwilixContainer,
  scope: ClubScope,
  em?: EntityManager,
): Promise<PeopleClubSettings> {
  if (!container.hasRegistration(CLUB_CORE_SETTINGS_SERVICE)) return FALLBACK_SETTINGS
  const service = container.resolve<ClubCoreSettingsService>(CLUB_CORE_SETTINGS_SERVICE)
  return (await service.get(scope, em)).values
}

/** The club's public slug, which names its address (many clubs spec phase 3, #631), or null; `em` as in `clubSettings`. */
export async function clubPublicSlug(
  container: AwilixContainer,
  scope: ClubScope,
  em?: EntityManager,
): Promise<string | null> {
  if (!container.hasRegistration(CLUB_CORE_SETTINGS_SERVICE)) return null
  const service = container.resolve<ClubCoreSettingsService>(CLUB_CORE_SETTINGS_SERVICE)
  return (await service.get(scope, em)).publicSettings.publicSlug
}

/** The club logo for the member header (#29): the authenticated image URL, or null (the header shows the name). */
export async function clubLogoUrl(container: AwilixContainer, scope: ClubScope): Promise<string | null> {
  if (!container.hasRegistration(CLUB_CORE_SETTINGS_SERVICE)) return null
  const service = container.resolve<ClubCoreSettingsService>(CLUB_CORE_SETTINGS_SERVICE)
  return (await service.get(scope)).publicSettings.logoUrl
}

/**
 * The sections of the club's PZPN-certified school (SZSP copy view spec REQ-SZ01, #1020), or none without `club_core`
 * or while the club has no certification level.
 */
export async function clubPzpnSchoolSectionIds(container: AwilixContainer, scope: ClubScope): Promise<string[]> {
  if (!container.hasRegistration(CLUB_CORE_SETTINGS_SERVICE)) return []
  const service = container.resolve<ClubCoreSettingsService>(CLUB_CORE_SETTINGS_SERVICE)
  if ((await service.get(scope)).values.pzpnCertificationLevel === null) return []
  return service.pzpnSchoolSectionIds(scope)
}

/** The club's colour for the member header bar (#486), or null (the default) without one or without `club_core`. */
export async function clubAccentOf(container: AwilixContainer, scope: ClubScope): Promise<ClubAccent | null> {
  if (!container.hasRegistration(CLUB_CORE_SETTINGS_SERVICE)) return null
  const service = container.resolve<ClubCoreSettingsService>(CLUB_CORE_SETTINGS_SERVICE)
  return clubAccent((await service.get(scope)).publicSettings.accentColor)
}

/** The club's full name for the Today header (R06.1, E20-S14 #493): the platform organization's name, or null. */
export async function clubOrganizationName(container: AwilixContainer, scope: ClubScope): Promise<string | null> {
  if (!container.hasRegistration(CLUB_CORE_SETTINGS_SERVICE)) return null
  const service = container.resolve<ClubCoreSettingsService>(CLUB_CORE_SETTINGS_SERVICE)
  return service.organizationName(scope)
}

/**
 * The club's own consent texts by key (`{ text, changedAt }`, club spec DD-39, people life-cycle spec DD-L11; #309).
 * A key without an entry uses the built-in text; without `club_core` every text is the built-in one.
 */
export type ClubConsentTexts = ClubSettingsSnapshot['consentTexts']

export async function clubConsentTexts(container: AwilixContainer, scope: ClubScope): Promise<ClubConsentTexts> {
  if (!container.hasRegistration(CLUB_CORE_SETTINGS_SERVICE)) return {}
  const service = container.resolve<ClubCoreSettingsService>(CLUB_CORE_SETTINGS_SERVICE)
  return (await service.get(scope)).consentTexts
}

/** Today's calendar date in the club's time zone; `em` as in `clubSettings`. */
export async function clubToday(
  container: AwilixContainer,
  scope: ClubScope,
  now: Date = new Date(),
  em?: EntityManager,
): Promise<CalendarDate> {
  const { timezone } = await clubSettings(container, scope, em)
  return calendarDateInZone(now, timezone)
}
