import { asFunction, asValue } from 'awilix'
import { registerNotificationTypes } from '@open-mercato/core/modules/notifications/lib/notification-type-registry'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AppContainer } from '@open-mercato/shared/lib/di/container'
import {
  CONTACT_RESOLVER_TOKEN,
  audienceProviderToken,
  clubMilestonesToken,
  clubStartStepsToken,
  clubUsageCountsToken,
} from '@vereino/core'
import {
  SCOPE_PROVIDER_TOKEN,
  createTokenLinkService,
  declareClubJobs,
  registerEmailTemplate,
  registerClubDataContributor,
  registerPilotSeedContributor,
} from '@/modules/foundation'
import {
  departureConfirmedTemplate,
  departureRequestDeclinedTemplate,
  departureRequestReceivedTemplate,
  lifeCycleNoticeTemplates,
  accountAgeNoticeTemplates,
  medicalReminderTemplates,
  accountSelfDeletedTemplates,
  invitationReminderTemplate,
} from './emails/templates'
import notificationTypes from './notifications'
import { clubAudienceProvider, createContactResolver, personsAudienceProvider } from './services/audience'
import type { ClubScope } from './services/club-clock'
import { PEOPLE_PAYMENTS_GATE, createPaymentsGate } from './services/payments-gate'
import { PEOPLE_MEDICAL_STATUS, createMedicalStatusReader } from './services/medical'
import { createPersonDirectory } from './services/person-directory'
import { PEOPLE_DUPLICATE_CANDIDATES, createDuplicateCandidates } from './services/duplicate-candidates'
import { syncPersonRoles, type PersonRoleSyncOutcome } from './services/role-sync'
import { createPeopleScopeService } from './services/scope-service'
import { PEOPLE_CLUB_JOBS } from './lib/club-jobs'
import { InvitationLink } from './data/entities'
import { INVITATION_LINK_TTL_MS } from './lib/invitation-links'
import {
  PEOPLE_ACCOUNT_LINK_CONTRIBUTION,
  PEOPLE_INVITATION_LINKS,
  createAccountLinkContribution,
} from './services/invitation-links'
import { PEOPLE_CLUB_TABLES } from './lib/club-tables'
import { peoplePilotSeedContributor } from './services/pilot-seed-contributor'
import { PEOPLE_ALL_CLUBS_CONTRIBUTOR, createPeopleAllClubsContributor } from './services/all-clubs-contribution'
import { createPeopleUsageContributor } from './services/usage-contributor'
import { createPeopleMilestonesContributor } from './services/milestones-contributor'
import { createPeopleStartStepsContributor } from './services/start-steps-contributor'

/** `people.scopeService` (club spec DD-06): the record-scope provider, also registered as `vereino.scopeProvider`. */
export const PEOPLE_SCOPE_SERVICE = 'people.scopeService' as const

/**
 * `people.personDirectory`: the decrypted names of persons of one organization (`findPersons(scope, ids, em?)`), their
 * account links (`findUserIds`), active guardians (`activeGuardians`), the holders of an active role
 * (`roleHolderIdsOn`, #93) and the consented public names of instructors (`publicNames`, #91), for the modules that require `people` (the `groups` roster, #30; the people a cancelled
 * session concerns, #31; the coach picker, #93).
 */
export const PEOPLE_PERSON_DIRECTORY = 'people.personDirectory' as const

/**
 * `people.roleSync`: `syncPerson(scope, personId)` recomputes one person's `auth` roles in its own transaction, for a
 * module whose records change a derived role (a `groups` participant membership makes an adult a payer, #30).
 */
export const PEOPLE_ROLE_SYNC = 'people.roleSync' as const

/**
 * `people.paymentsGate` (#27, R10): `check(subject)` / `assert(subject)` on the caller's own payments — a minor never
 * sees them, even with a manually granted `payments.view_own`. The phase 4 `payments` routes call `assert`.
 */
export { PEOPLE_PAYMENTS_GATE }

/**
 * Foundation III P-29 (#71): `people` registers the audience providers of the kinds it owns —
 * `vereino.audience.club` and `vereino.audience.persons` — and the contact resolver `vereino.contactResolver`
 * (accounts, addresses, languages, birth dates, guardians and the club's name, language and date). The foundation
 * resolves them with `hasRegistration` (`services/audience.ts`).
 */
export type PeopleRoleSync = {
  syncPerson(scope: ClubScope, personId: string): Promise<PersonRoleSyncOutcome>
}

/**
 * `people.invitationLinks` (personal invitation link spec REQ-IL03, Q-IL05; #868; foundation P-10): the token-link
 * service of `people_invitation_links` (`until_expiry`, 7 days) — the single DD-35 lookup of that table.
 */
const invitationLinks = createTokenLinkService(InvitationLink, {
  use: 'until_expiry',
  ttlMs: INVITATION_LINK_TTL_MS,
  dedicatedTable: true,
})

export function register(container: AppContainer) {
  // The module's per-club jobs, run by the foundation's club job sweep (many-clubs spec DD-M04, #629).
  declareClubJobs(PEOPLE_CLUB_JOBS)
  registerClubDataContributor(container, 'people', PEOPLE_CLUB_TABLES)
  // `club_core.pilotSeed.people` (pilot club seed spec PL-D04, #968): persons, guardianships, roles, test accounts.
  registerPilotSeedContributor(container, peoplePilotSeedContributor)
  // People life-cycle spec phase L4 (#306): the departure notices — in-app types and the e-mail templates (P-31).
  registerNotificationTypes(notificationTypes)
  registerEmailTemplate(container, departureRequestReceivedTemplate)
  registerEmailTemplate(container, departureRequestDeclinedTemplate)
  registerEmailTemplate(container, departureConfirmedTemplate)
  // Phase L8 (#310): the 18th-birthday and account-age notices.
  for (const template of lifeCycleNoticeTemplates) registerEmailTemplate(container, template)
  for (const template of accountAgeNoticeTemplates) registerEmailTemplate(container, template)
  // Training outlines and medical expiry spec phase 1 (#682): the medical certificate reminders.
  for (const template of medicalReminderTemplates) registerEmailTemplate(container, template)
  // Google Play spec DD-GP06 (#1192): "Delete account" — to the administrators and to the person (or the guardians).
  for (const template of accountSelfDeletedTemplates) registerEmailTemplate(container, template)
  // Family invitations spec phase 3 (#1848): the one reminder to a family that has not joined (e-mail only).
  registerEmailTemplate(container, invitationReminderTemplate)
  // Registrars run for every request and job container, so the services close over that container; the factories
  // take no parameters, which keeps them independent of CLASSIC parameter-name injection.
  const scopeService = asFunction(() => createPeopleScopeService(container)).scoped()
  const roleSync: PeopleRoleSync = { syncPerson: (scope, personId) => syncPersonRoles(container, scope, personId) }
  container.register({
    [PEOPLE_SCOPE_SERVICE]: scopeService,
    [SCOPE_PROVIDER_TOKEN]: asFunction(() => createPeopleScopeService(container)).scoped(),
    // `.proxy()` resolves `em` by property name, which survives bundler renaming under CLASSIC injection.
    [PEOPLE_PERSON_DIRECTORY]: asFunction((cradle: { em: EntityManager }) => createPersonDirectory(() => cradle.em))
      .scoped()
      .proxy(),
    [PEOPLE_ROLE_SYNC]: asFunction(() => roleSync).scoped(),
    // DD-O03 (#682): the medical certificate status of persons the caller holds in scope, for `groups` and `activities`.
    [PEOPLE_MEDICAL_STATUS]: asFunction(() => createMedicalStatusReader(container)).scoped(),
    [PEOPLE_PAYMENTS_GATE]: asFunction(() => createPaymentsGate(container)).scoped(),
    [PEOPLE_ALL_CLUBS_CONTRIBUTOR]: asValue(createPeopleAllClubsContributor()),
    // DD-J11, Q-J05 (section sign-up form spec): the possible duplicates of an applicant, for `enrolment`.
    [PEOPLE_DUPLICATE_CANDIDATES]: asFunction(() => createDuplicateCandidates(container)).scoped(),
    [audienceProviderToken('club')]: asValue(clubAudienceProvider),
    [audienceProviderToken('persons')]: asValue(personsAudienceProvider),
    [CONTACT_RESOLVER_TOKEN]: asValue(createContactResolver()),
    [PEOPLE_INVITATION_LINKS]: asValue(invitationLinks),
    // Guardian account spec phase 1 (#1139): the invitation helpers `account_links` reads with `hasRegistration`.
    [PEOPLE_ACCOUNT_LINK_CONTRIBUTION]: asFunction(() => createAccountLinkContribution(container)).scoped(),
    // `clubUsageCounts.people` (operator usage statistics spec DD-US02, DD-US05; #1396): the rolling sign-in counts
    // per role that `pilot_register`'s daily club job reads with `hasRegistration`. Integers only, in the caller's `em`.
    [clubUsageCountsToken('people')]: asFunction(() => createPeopleUsageContributor(container)).scoped(),
    // `clubStartSteps.people` (club start checklist spec DD-CS02; #1844): the families, coaches and first coach sign-in
    // steps of the "Start of the club" widget, which `club_core`'s start checklist reads with `hasRegistration`.
    [clubStartStepsToken('people')]: asFunction(() => createPeopleStartStepsContributor(container)).scoped(),
    // `clubMilestones.people` (#1950): the administrator, coach and family milestones of a club's first steps and the
    // sign-in milestones a sign-in reaches, for a consumer that reads them with `hasRegistration`. Instants only, in the
    // caller's `em`; the coach memberships through the optional `groups.directory`.
    [clubMilestonesToken('people')]: asFunction(() => createPeopleMilestonesContributor(container)).scoped(),
  })
}
