import { asFunction, asValue } from 'awilix'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AppContainer } from '@open-mercato/shared/lib/di/container'
import { audienceProviderToken, clubMilestonesToken, clubStartStepsToken, clubUsageCountsToken } from '@vereino/core'
import { GROUPS_ACTIVE_PARTICIPANT_COUNT, activeParticipantCount } from './services/active-participant-count'
import { GROUPS_ACTIVE_PARTICIPANT_COUNTS, createActiveParticipantCounts } from './services/active-participant-counts'
import { GROUPS_ACTIVE_PARTICIPANT_NAMES, createActiveParticipantNames } from './services/active-participant-names'
import { groupAudienceProvider, sectionAudienceProvider } from './services/audience'
import { GROUPS_APPLICATION_TARGETS, createApplicationTargets } from './services/application-targets'
import { GROUPS_DATA_EXPORT_CONTRIBUTOR, createDataExportContribution } from './services/data-export-contribution'
import { GROUPS_DEPARTURE_CONTRIBUTOR, departureContribution } from './services/departure-contribution'
import {
  GROUPS_DISCIPLINE_SEEDER,
  GROUPS_DISCIPLINE_USAGE,
  GROUPS_SECTION_LEVELS,
  createSectionLevels,
  disciplineSeeder,
  disciplineUsage,
} from './services/discipline'
import { createGroupDirectory } from './services/group-directory'
import { GROUPS_MEMBERSHIP_CONTRIBUTION, membershipContribution } from './services/membership-contribution'
import { GROUPS_MEMBERSHIP_IMPORTER, membershipImporter } from './services/membership-importer'
import { GROUPS_PERSON_FILTER, personFilter } from './services/person-filter'
import { GROUPS_PERSON_SECTIONS, createPersonSections } from './services/person-sections'
import { GROUPS_PUBLIC_CATALOG, createPublicCatalog } from './services/public-catalog'
import { GROUPS_SECTION_USAGE, sectionUsage } from './services/section-usage'
import { groupsUsageContributor } from './services/usage-contributor'
import { registerClubDataContributor } from '@/modules/foundation'
import { registerPilotSeedContributor } from '@/modules/foundation'
import { groupsPilotSeedContributor } from './services/pilot-seed-contributor'
import { createGroupsStartStepsContributor } from './services/start-steps-contributor'
import { groupsMilestonesContributor } from './services/milestones-contributor'
import { GROUPS_CLUB_TABLES } from './lib/club-tables'

/**
 * `groups.directory` (#31): `findGroups(scope, ids, em?)`, `rosterOn(scope, groupId, date, em?)`,
 * `leaderIdsOn(scope, date, em?)` (#93), `participantIdsOn(scope, date, em?)` (#1396),
 * `publicGroups(scope, sectionIds, em?)` (#91) and
 * `findExternalTeams(scope, ids, em?)` and `ageCategories(scope, entryIds, em?)` (#1632) — the groups (with their age
 * category entry), rosters, group leaders, external teams and age categories (name, upper age bound) of a club, for the
 * modules that require `groups` (`activities`).
 */
export const GROUPS_DIRECTORY = 'groups.directory' as const

/**
 * `groups` contributes the coach scope and the participant payer rule to `people` (club spec *Record scope*,
 * *Account payer*; #30) under the optional token `people` reads with `hasRegistration`
 * (`people/services/membership-contribution.ts`). The contribution is stateless: every call takes the caller's
 * EntityManager, so it is a value, not a scoped service.
 *
 * `groups.membershipImporter` (#65, D-026): the hook the `people` bulk import reads with `hasRegistration`
 * (`people/services/membership-importer.ts`) to turn a committed row's group label into a participant membership —
 * `resolveGroups(em, scope, names)` and `ensureParticipantMemberships(ctx, scope, items)`. Stateless as well: it works
 * in the caller's EntityManager and command context.
 *
 * `vereino.audience.section` and `vereino.audience.group` (foundation III P-29, #71): the audience providers of the kinds
 * `groups` owns — participants and coaches of the groups, active on the club's date. The foundation resolves them with
 * `hasRegistration`. Stateless values: every call takes the caller's context.
 *
 * `groups.sectionUsage` (UX parity spec REQ-U02, DD-U04): the active groups of a section, which `club_core` reads with
 * `hasRegistration` before it deactivates or deletes a section (`club_core/services/section-usage.ts`). Stateless: it
 * reads with the caller's EntityManager inside the command's transaction.
 *
 * `groups.disciplineSeeder` and `groups.disciplineUsage` (any-discipline spec DD-AD02, Q-AD05; #1501): the seed of a
 * discipline's age category dictionary and the count of a section's groups that carry a category, which `club_core`
 * reads with `hasRegistration` when a section takes or changes its discipline
 * (`club_core/services/discipline-contracts.ts`). Stateless: both work in the caller's EntityManager and transaction.
 * The seeder also creates the discipline's level dictionary, and the usage count includes groups with a level (#1502).
 *
 * `groups.sectionLevels` (any-discipline spec DD-AD09, #1502): `levelsOfSection({ tenantId, organizationId, sectionId })`
 * — the level entries of a section's discipline, for E47 (Enterprise) to read with `hasRegistration`; open core has no
 * consumer. It reads in the club scope the caller passes, which must be its trusted scope.
 *
 * `groups.personFilter` (UX parity spec REQ-U01, DD-U01): the ids of the people with an active membership matching a
 * section, a group or membership roles, which the `people` list reads with `hasRegistration`
 * (`people/services/person-filter.ts`) and intersects into its own filter. Stateless: it reads with the caller's
 * EntityManager.
 *
 * `people.departure.groups` (people life-cycle spec DD-L03, #306): the departure contributor `people` reads with
 * `hasRegistration` (`people/services/departure.ts`) — a leaving person's memberships end on the last day (or are
 * removed when they would start later), with the undo and the `groups.membership.*` events after the commit.
 * Stateless: it works in the caller's EntityManager, inside the departure's transaction.
 *
 * `groups.publicCatalog` (club spec DD-28, DD-29; #91): the public groups block of a section's public page, which
 * `club_core` reads with `hasRegistration` (`club_core/services/public-blocks.ts`).
 *
 * `people.dataExport.groups` (person data export spec DD-X01, #527): the subject's memberships for the art. 15/20 file,
 * which `people` reads with `hasRegistration` (`people/services/data-export.ts`). It reads with the caller's
 * EntityManager; the container gives the club's day for each membership's status.
 *
 * `groups.applicationTargets` (sign-up form spec DD-J05, #798): the groups of a section with their age fit rule, limit
 * of places and places taken on a date, for the section sign-up form (`enrolment`), which reads it with
 * `hasRegistration` (`services/application-targets.ts`). With `lockGroupId` and the caller's `em` it row-locks that
 * group first, inside the caller's transaction (DD-J10a).
 *
 * `groups.personSections` (section vocabulary spec REQ-SV04, #1680): the sections of the groups in which given persons
 * coach or take part on the club day, which `club_core.vocabulary` reads with `hasRegistration`
 * (`club_core/services/vocabulary.ts`). It reads in the trusted scope the caller passes.
 *
 * `groupsActiveParticipantCount` (pilot register spec DD-PR06, #994): the number of distinct participants of a club in a
 * window of dates, the one integer `pilot_register`'s monthly snapshot reads with `hasRegistration`. Stateless: it reads
 * with the caller's EntityManager in the caller's club scope.
 *
 * `groups.activeParticipantCounts` (#1700, D-067 PC-2): `activeParticipantCounts(scope, groupIds, onDate)` → per
 * requested group, the number of distinct people with a `participant` membership active on the date in a live group
 * (a group of another club or a deleted one counts 0). Counts only, no person id; any module may read it with
 * `hasRegistration`, in its trusted scope.
 *
 * `groups.activeParticipantNames` (#1860, D-067 PC-7): `activeParticipantNames(scope, groupIds, onDate)` → per
 * requested group, `{ firstName, lastName }[]` of the same participants, sorted by surname (empty for a group of
 * another club or a deleted one). Names only: no person id, no contact, no birth date; read in the caller's trusted
 * scope with `hasRegistration`.
 */
export function register(container: AppContainer) {
  registerClubDataContributor(container, 'groups', GROUPS_CLUB_TABLES)
  // `club_core.pilotSeed.groups` (pilot club seed spec PL-D04, #968): season, groups, opponent and memberships.
  registerPilotSeedContributor(container, groupsPilotSeedContributor)
  container.register({
    [GROUPS_MEMBERSHIP_CONTRIBUTION]: asValue(membershipContribution),
    [GROUPS_MEMBERSHIP_IMPORTER]: asValue(membershipImporter),
    [GROUPS_SECTION_USAGE]: asValue(sectionUsage),
    [GROUPS_DISCIPLINE_SEEDER]: asValue(disciplineSeeder),
    [GROUPS_DISCIPLINE_USAGE]: asValue(disciplineUsage),
    [GROUPS_PERSON_FILTER]: asValue(personFilter),
    [GROUPS_ACTIVE_PARTICIPANT_COUNT]: asValue(activeParticipantCount),
    // `clubUsageCounts.groups` (#1951): participants and groups, totals and the day's additions; counts only.
    [clubUsageCountsToken('groups')]: asValue(groupsUsageContributor),
    [GROUPS_DEPARTURE_CONTRIBUTOR]: asValue(departureContribution),
    [GROUPS_SECTION_LEVELS]: asFunction(() => createSectionLevels(container)).scoped(),
    [GROUPS_PUBLIC_CATALOG]: asFunction(() => createPublicCatalog(container)).scoped(),
    [GROUPS_APPLICATION_TARGETS]: asFunction(() => createApplicationTargets(container)).scoped(),
    [GROUPS_DATA_EXPORT_CONTRIBUTOR]: asFunction(() => createDataExportContribution(container)).scoped(),
    [GROUPS_PERSON_SECTIONS]: asFunction((cradle: { em: EntityManager }) =>
      createPersonSections(() => cradle.em, container),
    )
      .scoped()
      .proxy(),
    [GROUPS_ACTIVE_PARTICIPANT_COUNTS]: asFunction((cradle: { em: EntityManager }) =>
      createActiveParticipantCounts(() => cradle.em),
    )
      .scoped()
      .proxy(),
    [GROUPS_ACTIVE_PARTICIPANT_NAMES]: asFunction((cradle: { em: EntityManager }) =>
      createActiveParticipantNames(() => cradle.em, container),
    )
      .scoped()
      .proxy(),
    // `clubStartSteps.groups` (club start checklist spec DD-CS02; #1843): the season and groups steps of the "Start of
    // the club" widget, which `club_core`'s route reads with `hasRegistration`. Booleans only, in the caller's `em`.
    [clubStartStepsToken('groups')]: asFunction(() => createGroupsStartStepsContributor(container)).scoped(),
    // `clubMilestones.groups` (#1950): the creation time of the club's first group, for a consumer that reads it with
    // `hasRegistration`. The instant only; stateless, in the caller's `em`.
    [clubMilestonesToken('groups')]: asValue(groupsMilestonesContributor),
    [audienceProviderToken('section')]: asValue(sectionAudienceProvider),
    [audienceProviderToken('group')]: asValue(groupAudienceProvider),
    // `.proxy()` resolves `em` by property name, which survives bundler renaming under CLASSIC injection.
    [GROUPS_DIRECTORY]: asFunction((cradle: { em: EntityManager }) => createGroupDirectory(() => cradle.em))
      .scoped()
      .proxy(),
  })
}
