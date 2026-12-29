import { asFunction, asValue } from 'awilix'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AppContainer } from '@open-mercato/shared/lib/di/container'
import { registerNotificationTypes } from '@open-mercato/core/modules/notifications/lib/notification-type-registry'
import { audienceProviderToken, clubMilestonesToken, clubStartStepsToken, clubUsageCountsToken } from '@vereino/core'
import {
  createTokenLinkService,
  declareClubJobs,
  registerEmailTemplate,
  registerClubDataContributor,
  registerPilotSeedContributor,
} from '@/modules/foundation'
import { CalendarFeed, DeclarationToken } from './data/entities'
import { ACTIVITIES_CALENDAR_FEEDS, CALENDAR_FEED_TTL_MS } from './lib/calendar-feed'
import {
  declarationLinkTemplate,
  szspLockDueTemplate,
  szspOutlineDueTemplate,
  szspPlanningDueTemplate,
} from './emails/templates'
import { DECLARATION_LINK_TTL_MS } from './lib/declaration-links'
import notificationTypes from './notifications'
import { ACTIVITIES_ATTENDANCE_STATS, createAttendanceStats } from './services/attendance-stats'
import { ACTIVITIES_ATTENDANCE_SUMMARY, createAttendanceSummary } from './services/attendance-summary'
import { activityAudienceProvider, occurrenceAudienceProvider } from './services/audience'
import { ACTIVITIES_DECLARATION_LINKS } from './services/declaration-links'
import { ACTIVITIES_DATA_EXPORT_CONTRIBUTOR, createDataExportContribution } from './services/data-export-contribution'
import { ACTIVITIES_DEPARTURE_CONTRIBUTOR, createDepartureContribution } from './services/departure-contribution'
import { publicPhotosOf } from './services/club-event-pictures'
import { ACTIVITIES_GROUP_USAGE, groupUsage } from './services/group-usage'
import { ACTIVITIES_DISCIPLINE_SEEDER, disciplineSeeder } from './services/discipline-seeder'
import { ACTIVITIES_CLUB_EVENT_FACTS, createClubEventFacts } from './services/club-event-facts'
import { ACTIVITIES_OCCURRENCE_FACTS, createOccurrenceFacts } from './services/occurrence-facts'
import { activitiesPilotSeedContributor } from './services/pilot-seed-contributor'
import { ACTIVITIES_PLACE_SESSIONS, createPlaceSessions } from './services/place-sessions'
import { ACTIVITIES_PLACE_USAGE, placeUsage } from './services/place-usage'
import { ACTIVITIES_PLANNED_SESSION_COUNT, plannedSessionCount } from './services/planned-session-count'
import { ACTIVITIES_PUBLIC_EVENTS, createPublicEvents } from './services/public-events'
import { ACTIVITIES_PUBLIC_SCHEDULE, createPublicSchedule } from './services/public-schedule'
import { ACTIVITIES_SCHEDULE_DIRECTORY, createScheduleDirectory } from './services/schedule-directory'
import { ACTIVITIES_SEASON_CONTRIBUTOR, seasonContribution } from './services/season-rollover'
import { ACTIVITIES_SHARE_TEXT, createShareText } from './services/share-text'
import { createActivitiesStartStepsContributor } from './services/start-steps-contributor'
import { activitiesUsageContributor } from './services/usage-contributor'
import { activitiesMilestonesContributor } from './services/milestones-contributor'
import {
  ACTIVITIES_SQUADS,
  LIFTS_CALLED_UP_TOKEN,
  createActivitiesSquads,
  createLiftsCalledUp,
} from './services/squads'
import { ACTIVITIES_CLUB_JOBS } from './lib/club-jobs'
import { ACTIVITIES_CLUB_TABLES } from './lib/club-tables'
import { SQUAD_PUSH_ENTRIES, squadPushToken } from './lib/squads'
import {
  ACTIVITIES_ALL_CLUBS_CONTRIBUTOR,
  createActivitiesAllClubsContributor,
} from './services/all-clubs-contribution'

/** The token `people` reads (`IMAGE_USAGE_TOKEN` in `people/services/image-history.ts`). */
const ACTIVITIES_IMAGE_USAGE = 'people.imageUsage.activities'

/**
 * `vereino.audience.activity` and `vereino.audience.occurrence` (foundation III P-29, DD-M05; #71): the audience
 * providers of the kinds `activities` owns — an activity's group roster and default coach, a session's group roster on
 * its date and its coach. The foundation resolves them with `hasRegistration`; stateless values, every call takes the
 * caller's context.
 *
 * `activities.scheduleDirectory` (#35): activities and sessions by id and the ones an author's grants cover, for
 * `communication` (announcement targets, the cancellation thread). `activities.shareText` (#35, foundation III DD-M14):
 * the share text of a session with the link to the public session page. `communication` reads both with
 * `hasRegistration`.
 *
 * `activities.declarationLinks` (REQ-017, foundation P-10): the token-link service of `activities_declaration_tokens`
 * (`until_expiry`, at most 31 days, a link ends with its session) — the single DD-35 lookup of that table. The e-mail
 * template `activities.declaration_link` (P-31) is registered for every request and job container, so the dispatch
 * worker finds it, and the in-app types are added to the platform's registry for the worker process too (see
 * `communication/di.ts`).
 *
 * `activities.publicSchedule` (club spec DD-28, DD-29; #91): the public groups' schedule on a section's public page;
 * `activities.publicEvents` (navigation spec REQ-N13, #263): the one-off events of public groups on the public Events
 * page P-06. `club_core` reads both with `hasRegistration`.
 *
 * `activities.placeSessions` (facilities spec DD-20, #121): the planned sessions on places in a window and the
 * reschedule flag a closure sets on them, for `facilities`. Any module that reads it with `hasRegistration` may pass
 * the read option `{ include: ['cancelled', 'done'] }` to `plannedSessions` (#1700, D-067 PC-1); every entry carries
 * the session's id, date, start, end, place, status, activity, group, section and coach, and `cancelledAt` (#1781):
 * when a cancelled session was cancelled, null for any other status and for a cancellation made before it was
 * recorded. The default reads `planned` sessions only. No route exposes it.
 *
 * `activities.groupUsage` (groups and activities parity spec REQ-A02, REQ-A03; #266, #267): the number of a group's
 * matches, which `groups` reads with `hasRegistration` before a team becomes a class group, and whether a membership
 * was used, which it reads before a started membership is removed (`groups/services/group-usage.ts`).
 * Stateless: it reads with the caller's EntityManager inside the command's transaction.
 *
 * `activities.placeUsage` (club events spec REQ-T06, #377): whether a live activity or session points at a place,
 * which `club_core` reads with `hasRegistration` before the undo of an added external place removes it
 * (`club_core/services/place-usage.ts`). Stateless: it reads with the caller's EntityManager inside the undo.
 *
 * `groups.season.activities` (people life-cycle spec REQ-L08, DD-L10; #311): the season contributor `groups` reads
 * with `hasRegistration` (`groups/services/season-rollover.ts`) — the recurring activities of the rolled-over groups end
 * on the old season's last day and may be copied into the new season. Stateless: it works in the caller's
 * EntityManager, inside the rollover's transaction.
 */
const declarationLinks = createTokenLinkService(DeclarationToken, {
  use: 'until_expiry',
  ttlMs: DECLARATION_LINK_TTL_MS,
  dedicatedTable: true,
})

/**
 * `activities.calendarFeeds` (calendar subscription feed spec DD-CF03; #1827): the token-link service of
 * `activities_calendar_feeds` (`until_expiry`, 365 days, Q-CF07). The feed route reads it with `inspect` only — the one
 * DD-35 lookup of that table, run from `services/calendar-feeds.ts` — and the purge job deletes dead feeds.
 */
const calendarFeeds = createTokenLinkService(CalendarFeed, {
  use: 'until_expiry',
  ttlMs: CALENDAR_FEED_TTL_MS,
  dedicatedTable: true,
})

export function register(container: AppContainer) {
  // The module's per-club jobs, run by the foundation's club job sweep (many-clubs spec DD-M04, #629).
  declareClubJobs(ACTIVITIES_CLUB_JOBS)
  registerClubDataContributor(container, 'activities', ACTIVITIES_CLUB_TABLES)
  // `club_core.pilotSeed.activities` (pilot club seed spec PL-D04, #968): series, history, matches, absences.
  registerPilotSeedContributor(container, activitiesPilotSeedContributor)
  registerNotificationTypes(notificationTypes)
  registerEmailTemplate(container, declarationLinkTemplate)
  registerEmailTemplate(container, szspPlanningDueTemplate)
  registerEmailTemplate(container, szspLockDueTemplate)
  registerEmailTemplate(container, szspOutlineDueTemplate)
  container.register({
    [ACTIVITIES_DECLARATION_LINKS]: asValue(declarationLinks),
    [ACTIVITIES_CALENDAR_FEEDS]: asValue(calendarFeeds),
    [ACTIVITIES_ALL_CLUBS_CONTRIBUTOR]: asValue(createActivitiesAllClubsContributor()),
    [ACTIVITIES_GROUP_USAGE]: asValue(groupUsage),
    // `activities.disciplineSeeder` (any-discipline spec DD-AD11, #1503): the competition policy row, seeded by the
    // section commands of `club_core` in their transaction when a discipline offering `competition` is first used.
    [ACTIVITIES_DISCIPLINE_SEEDER]: asValue(disciplineSeeder),
    [ACTIVITIES_PLACE_USAGE]: asValue(placeUsage),
    // `activities.plannedSessionCount` (course fees spec DD-CF04, Q-CF11; #1489): a group's planned, not cancelled
    // sessions in a window of dates, generated or still in its series rules past the horizon, which `payments` reads
    // for a course term. Stateless, in the caller's scope and EntityManager.
    [ACTIVITIES_PLANNED_SESSION_COUNT]: asValue(plannedSessionCount),
    [ACTIVITIES_SEASON_CONTRIBUTOR]: asValue(seasonContribution),
    // `clubUsageCounts.activities` (operator usage statistics spec DD-US02; #1396): sessions held, recorded and
    // cancelled, family declarations and club events of a club day, which `pilot_register`'s daily club job reads with
    // `hasRegistration`. Integers only; stateless, in the caller's `em`.
    [clubUsageCountsToken('activities')]: asValue(activitiesUsageContributor),
    // `clubMilestones.activities` (#1950): the start of the club's first session with attendance, for a consumer that
    // reads it with `hasRegistration`. The instant only; stateless, in the caller's `em`.
    [clubMilestonesToken('activities')]: asValue(activitiesMilestonesContributor),
    // `clubStartSteps.activities` (club start checklist spec DD-CS02; #2096): the training schedule step of the "Start of
    // the club" widget, each active group with a planned series. A boolean only; in the caller's `em`.
    [clubStartStepsToken('activities')]: asFunction(() => createActivitiesStartStepsContributor(container)).scoped(),
    [audienceProviderToken('activity')]: asValue(activityAudienceProvider),
    [audienceProviderToken('occurrence')]: asValue(occurrenceAudienceProvider),
    // `.proxy()` resolves `em` by property name, which survives bundler renaming under CLASSIC injection.
    [ACTIVITIES_SCHEDULE_DIRECTORY]: asFunction((cradle: { em: EntityManager }) =>
      createScheduleDirectory(() => cradle.em),
    )
      .scoped()
      .proxy(),
    [ACTIVITIES_PLACE_SESSIONS]: asFunction((cradle: { em: EntityManager }) =>
      createPlaceSessions(() => cradle.em, container),
    )
      .scoped()
      .proxy(),
    [ACTIVITIES_SHARE_TEXT]: asFunction(() => createShareText(container)).scoped(),
    [ACTIVITIES_PUBLIC_SCHEDULE]: asFunction(() => createPublicSchedule(container)).scoped(),
    [ACTIVITIES_PUBLIC_EVENTS]: asFunction(() => createPublicEvents(container)).scoped(),
    // `people.departure.activities` (people life-cycle spec REQ-L04, #307): the departure contributor `people` reads
    // with `hasRegistration` — a leaving coach's future sessions and default-coach activities are handed over or freed
    // from the day after the last day, with substitution entries, the undo and the coach events after the commit.
    [ACTIVITIES_DEPARTURE_CONTRIBUTOR]: asFunction(() => createDepartureContribution(container)).scoped(),
    // `people.dataExport.activities` (person data export spec DD-X01, #527): the export contributor `people` reads with
    // `hasRegistration` — the subject's attendance, declaration links, the contact reads that returned their contacts and
    // the substitutions where they are a coach, with staff actions counted. Read only, in the caller's EntityManager.
    [ACTIVITIES_DATA_EXPORT_CONTRIBUTOR]: asFunction(() => createDataExportContribution(container)).scoped(),
    // `activities.occurrenceFacts` (training outlines spec DD-O07a, #683): the facts of sessions and activities by id
    // in the caller's organization, which `training` reads with `hasRegistration` (attach scope, the 72-hour lock,
    // series copies, the print header). Read only.
    [ACTIVITIES_OCCURRENCE_FACTS]: asFunction(() => createOccurrenceFacts(container)).scoped(),
    // `activities.clubEventFacts` (open tournaments spec DD-OE03, Q-OE03; #1111): the facts of club events by id or
    // public slug, with the span of their live parts, which `open_events` reads with `hasRegistration`. Read only.
    [ACTIVITIES_CLUB_EVENT_FACTS]: asFunction(() => createClubEventFacts(container)).scoped(),
    // `activitiesAttendanceSummary` (#1646; grant settlement spec DD-G11): the sessions of some groups in a range of
    // club-zone days with length, lead coaches, stored status and present count (and, with `named`, each person's
    // mark), in the caller's club scope. A generic, optional read for any module; read only, no command import.
    [ACTIVITIES_ATTENDANCE_SUMMARY]: asFunction(() => createAttendanceSummary(container)).scoped(),
    // `activitiesAttendanceStats` (E51, D-068; #1687): attendance statistics of a group (this month, last month, the
    // season, its children and the fading flag), computed on the fly in the caller's club scope. Read only.
    [ACTIVITIES_ATTENDANCE_STATS]: asFunction(() => createAttendanceStats(container)).scoped(),
    // `activities.squads` (match call-up spec phase 1, #1927): who is called up on a session — the roster narrowed by a
    // sent squad of a match, sparring or tournament, the whole roster otherwise (DD-SQ04). Read only.
    [ACTIVITIES_SQUADS]: asFunction(() => createActivitiesSquads(container)).scoped(),
    // `lifts.calledUp` (parent lifts spec LF-D05, match call-up spec REQ-SQ04): the lifts circle of a session with a
    // sent squad narrows to it; `lifts` reads the seam with `hasRegistration` and keeps the families who already hold a
    // lift or a request there (DD-SQ10). Read only.
    [LIFTS_CALLED_UP_TOKEN]: asFunction(() => createLiftsCalledUp(container)).scoped(),
    // The push allow-list entries of the call-up notices (match call-up spec phase 2, REQ-SQ05, Q-SQ03; #1928): category
    // `attendance`, the child's first name and the session's day and time. Plain values under `web_push`'s registration
    // token (#1700), so `activities` imports nothing from `web_push`; `web_push` checks each entry before use.
    ...Object.fromEntries(SQUAD_PUSH_ENTRIES.map((entry) => [squadPushToken(entry.type), asValue(entry)])),
    // `people.imageUsage.activities` (event photos spec REQ-I06, #872): the public photos that show a person now,
    // counted with their events' public pages, for the guardian's image consent row. `people` reads it with
    // `hasRegistration`; read only, in the caller's scope.
    [ACTIVITIES_IMAGE_USAGE]: asValue({
      publicPhotos: (scope: { tenantId: string; organizationId: string }, personId: string, em?: EntityManager) =>
        publicPhotosOf(container, scope, personId, em),
    }),
  })
}
