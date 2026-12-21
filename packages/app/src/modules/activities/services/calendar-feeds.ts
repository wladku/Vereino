// The personal calendar subscription feed (calendar subscription feed spec, E56; phase 1 #1827, phase 2 #1852): what
// the member's profile section reads about their own feed, and the sessionless read behind
// `GET /api/activities/calendar-feeds/{token}`. Phase 2 adds the coach's groups and substituted sessions (`as=coach`,
// through `staffCalendar` in feed mode) while the holder still has `activities.coach`, checked on every read.
//
// System scope (Q-CF10, approved by the owner on #1771, 2026-12-20; recorded in `AGENTS.md`): `readCalendarFeed` runs,
// only on a club's own address and after the D-024 host lookup (`clubCorePublicSite.clubForHost`), the one read-only,
// index-backed lookup of `activities_calendar_feeds.token_hash` (`TokenLinkService.inspect`, narrowed to the host's
// club, so a foreign token answers like an unknown one). It returns at most one feed, and every further query runs in
// that feed's tenant and organization; the same function reads that club's access state through
// `clubCore.accessState.restrictedClubOf` for the found tenant only. Every refusal (switch off, a host that names no
// club, an unknown, malformed, foreign, revoked or expired token, a restricted club, an account that is gone, blocked
// or without `people.self`) answers the same null, which the route turns into one 404. Nothing here logs, audits or
// stores the raw token; the only write is `last_read_on`, at most once a club day (the S8.6 deviation of Q-CF10).
//
// Not registered in DI: it reaches the calendar reads, which import command files (`di-commands:check`).
import type { LockMode } from '@mikro-orm/core'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import type { RbacService } from '@open-mercato/core/modules/auth/services/rbacService'
import { User } from '@open-mercato/core/modules/auth/data/entities'
import { createLogger } from '@open-mercato/shared/lib/logger'
import { getSecurityEmailBaseUrl } from '@open-mercato/shared/lib/url'
import { calendarDateInZone, clubOrigin, type CalendarDate, type Scope } from '@vereino/core'
import {
  clubLabelOfHost,
  contactResolver,
  renderLocalized,
  scopeContract,
  type TokenLinkService,
} from '@/modules/foundation'
import type { ClubCoreAccessState } from '../../club_core/services/access-state'
import type { ClubCorePublicSite } from '../../club_core/services/public-site'
import { CalendarFeed } from '../data/entities'
import {
  ACTIVITIES_CALENDAR_FEEDS,
  CALENDAR_FEED_COACH_FEATURE,
  calendarFeedWindow,
  calendarFeedsEnabled,
  expiryReminderDue,
  feedEventLocation,
  feedEventStatus,
  feedEventTitle,
  renderCalendarFeed,
  type CalendarFeedPerspective,
  type FeedEvent,
} from '../lib/calendar-feed'
import { memberCalendar, staffCalendar, type CalendarEntry } from './calendar'
import { attendanceSettings, type ActivitiesScope } from './directory'

const logger = createLogger('activities').child({ component: 'calendar-feeds' })

const PUBLIC_SITE = 'clubCorePublicSite'
const ACCESS_STATE = 'clubCore.accessState'

export type CalendarFeedService = TokenLinkService<CalendarFeed>

export function calendarFeedService(container: AwilixContainer): CalendarFeedService {
  return container.resolve<CalendarFeedService>(ACTIVITIES_CALENDAR_FEEDS)
}

/** The member's own live feed in the club (at most one: the partial unique index). */
export function ownLiveFeed(
  em: EntityManager,
  scope: ActivitiesScope,
  userId: string,
  lock?: { lockMode: LockMode.PESSIMISTIC_WRITE },
): Promise<CalendarFeed | null> {
  return em.findOne(CalendarFeed, { ...scope, userId, deletedAt: null, expiresAt: { $gt: new Date() } }, lock ?? {})
}

/** What the profile section reads about a feed; never the address or the hash. */
export type CalendarFeedView = {
  id: string
  perspectives: CalendarFeedPerspective[]
  showPlace: boolean
  showFirstNames: boolean
  locale: string
  createdAt: string
  expiresAt: string
  lastReadOn: CalendarDate | null
  updatedAt: string
}

export function calendarFeedView(row: CalendarFeed): CalendarFeedView {
  return {
    id: row.id,
    perspectives: row.perspectives as CalendarFeedPerspective[],
    showPlace: row.showPlace,
    showFirstNames: row.showFirstNames,
    locale: row.locale,
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    lastReadOn: row.lastReadOn ?? null,
    updatedAt: row.updatedAt.toISOString(),
  }
}

/** The perspectives the grants allow: `self` with a `self` grant, `wards` with at least one ward. */
export function grantedPerspectives(grants: Scope): { self: boolean; wards: boolean } {
  const ids = (kind: 'self' | 'guardian') =>
    grants.filter((grant) => grant.kind === kind).flatMap((grant) => [...(grant.ids ?? [])])
  return { self: ids('self').length > 0, wards: ids('guardian').length > 0 }
}

export type CalendarFeedState = {
  available: { enabled: boolean; self: boolean; wards: boolean; coach: boolean }
  feed: CalendarFeedView | null
}

/** Whether the user holds `activities.coach` in the club: the `coach` perspective's gate (REQ-CF03). */
export function holdsCoachFeature(
  container: AwilixContainer,
  userId: string,
  scope: ActivitiesScope,
): Promise<boolean> {
  return container.resolve<RbacService>('rbacService').userHasAllFeatures(userId, [CALENDAR_FEED_COACH_FEATURE], scope)
}

/** `GET /api/activities/calendar-feed`: the switch, the perspectives the caller may tick, and their own feed. */
export async function calendarFeedState(
  container: AwilixContainer,
  scope: ActivitiesScope,
  grants: Scope,
  userId: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<CalendarFeedState> {
  if (!calendarFeedsEnabled(env)) {
    return { available: { enabled: false, self: false, wards: false, coach: false }, feed: null }
  }
  const em = container.resolve<EntityManager>('em').fork()
  const [feed, coach] = await Promise.all([ownLiveFeed(em, scope, userId), holdsCoachFeature(container, userId, scope)])
  return {
    available: { enabled: true, ...grantedPerspectives(grants), coach },
    feed: feed ? calendarFeedView(feed) : null,
  }
}

/** The club's name, its links' base (its address, else `APP_URL`) and its club day. */
export async function clubOfFeed(
  container: AwilixContainer,
  scope: ActivitiesScope,
  em?: EntityManager,
): Promise<{ name: string; baseUrl: string; today: CalendarDate }> {
  const club = await contactResolver(container).club({ container, ...scope, scope: [], em })
  const baseUrl = clubOrigin(club.publicSlug ?? null, process.env) ?? getSecurityEmailBaseUrl(undefined)
  return { name: club.name, baseUrl: baseUrl.replace(/\/+$/, ''), today: club.today }
}

/** *Domain Vocabulary* → Active holder: the user exists, is not deleted or blocked, and holds `people.self` there. */
async function activeHolder(
  container: AwilixContainer,
  em: EntityManager,
  scope: ActivitiesScope,
  userId: string,
): Promise<boolean> {
  const user = await em.findOne(
    User,
    { id: userId, tenantId: scope.tenantId, deletedAt: null },
    { fields: ['id', 'isConfirmed'] },
  )
  // A blocked account (`people.persons.update_account`) is an unconfirmed platform user.
  if (!user?.isConfirmed) return false
  const rbac = container.resolve<RbacService>('rbacService')
  return rbac.userHasAllFeatures(userId, ['people.self'], scope)
}

type MergedEntry = { entry: CalendarEntry; firstNames: string[] }

/**
 * One event per session: the member's own, the wards' and the coached entries merged, with the wards' first names. A
 * session the member both coaches and takes part in (or a ward does) appears once.
 */
function mergeEntries(
  own: readonly CalendarEntry[],
  wards: readonly CalendarEntry[],
  coached: readonly CalendarEntry[] = [],
): MergedEntry[] {
  const merged = new Map<string, MergedEntry>()
  for (const entry of [...own, ...coached]) {
    if (!merged.has(entry.occurrence.id)) merged.set(entry.occurrence.id, { entry, firstNames: [] })
  }
  for (const entry of wards) {
    const names = entry.persons.map((person) => person.firstName)
    const existing = merged.get(entry.occurrence.id)
    if (existing) existing.firstNames.push(...names)
    else merged.set(entry.occurrence.id, { entry, firstNames: names })
  }
  return [...merged.values()].sort(
    (a, b) =>
      a.entry.occurrence.startAt.localeCompare(b.entry.occurrence.startAt) ||
      a.entry.occurrence.id.localeCompare(b.entry.occurrence.id),
  )
}

/** The feed's sessions, as the holder's current grants show them (REQ-CF02). */
async function feedEntries(
  container: AwilixContainer,
  scope: ActivitiesScope,
  feed: CalendarFeed,
  timeZone: string,
  today: CalendarDate,
  now: Date,
): Promise<MergedEntry[]> {
  const grants = await scopeContract.resolve({
    container,
    auth: { sub: feed.userId, tenantId: scope.tenantId, orgId: scope.organizationId },
    selectedOrganizationId: scope.organizationId,
  })
  const ids = (kind: 'self' | 'guardian') =>
    grants.filter((grant) => grant.kind === kind).flatMap((grant) => [...(grant.ids ?? [])])
  const selfIds = feed.perspectives.includes('self') ? ids('self').slice(0, 1) : []
  const wardIds = feed.perspectives.includes('wards') ? ids('guardian') : []
  const window = calendarFeedWindow(today)
  const ctx = { container }
  // REQ-CF03: the coached groups and substituted sessions only while the holder still has `activities.coach`.
  const coaches = feed.perspectives.includes('coach') && (await holdsCoachFeature(container, feed.userId, scope))
  const [own, wards, coached] = await Promise.all([
    memberCalendar(ctx, scope, 'self', selfIds, window, timeZone, now, { feed: true }),
    memberCalendar(ctx, scope, 'guardian', wardIds, window, timeZone, now, { feed: true }),
    coaches
      ? staffCalendar(ctx, scope, grants, 'coach', window, timeZone, now, undefined, undefined, { feed: true })
      : Promise.resolve([]),
  ])
  return mergeEntries(own, wards, coached)
}

/**
 * The `text/calendar` body of a feed, or null for every refusal (the route answers one 404). `hostHeader` is the
 * request's `Host`: the feed answers only on its own club's address (DD-CF07).
 */
export async function readCalendarFeed(
  container: AwilixContainer,
  hostHeader: string | null,
  rawToken: string,
  now: Date = new Date(),
  env: NodeJS.ProcessEnv = process.env,
): Promise<string | null> {
  if (!calendarFeedsEnabled(env)) return null
  const label = clubLabelOfHost(hostHeader, env)
  if (!label || !container.hasRegistration(PUBLIC_SITE)) return null
  const club = await container.resolve<ClubCorePublicSite>(PUBLIC_SITE).clubForHost(label)
  if (!club) return null
  const scope = { tenantId: club.tenantId, organizationId: club.organizationId }
  const em = container.resolve<EntityManager>('em').fork()
  const found = await calendarFeedService(container).inspect(em, rawToken, { scope })
  if (!found || found.state !== 'active') return null
  const feed = found.view.link
  if (container.hasRegistration(ACCESS_STATE)) {
    if (await container.resolve<ClubCoreAccessState>(ACCESS_STATE).restrictedClubOf(scope.tenantId)) return null
  }
  if (!(await activeHolder(container, em, scope, feed.userId))) return null

  const [{ timeZone }, facts] = await Promise.all([attendanceSettings(container, scope), clubOfFeed(container, scope)])
  const today = calendarDateInZone(now, timeZone)
  const entries = await feedEntries(container, scope, feed, timeZone, today, now)
  const body = await renderLocalized(feed.locale, (t) => {
    const cancelledPrefix = t('activities.calendarFeed.document.cancelledPrefix', 'Cancelled: ')
    const details = t('activities.calendarFeed.document.details', 'Details in Vereino')
    const events = entries.map(({ entry, firstNames }): FeedEvent => {
      const { occurrence } = entry
      const url = `${facts.baseUrl}/club/occurrences/${encodeURIComponent(occurrence.id)}`
      const status = feedEventStatus(occurrence.status, occurrence.needsReschedule)
      return {
        id: occurrence.id,
        start: new Date(occurrence.startAt),
        end: new Date(occurrence.endAt),
        updatedAt: new Date(occurrence.updatedAt),
        summary: feedEventTitle(
          {
            groupName: occurrence.groupName,
            activityName: occurrence.activityName,
            typeLabel: t(`activities.types.${occurrence.activityType ?? 'other'}`, occurrence.activityType ?? 'other'),
            clubEventName: occurrence.clubEvent?.name ?? null,
            cancelled: status === 'CANCELLED',
            firstNames: feed.showFirstNames ? firstNames : [],
          },
          cancelledPrefix,
        ),
        description: `${url}\n${details}`,
        url,
        status,
        location: feed.showPlace ? feedEventLocation(occurrence.placeName, occurrence.placeAddress) : null,
      }
    })
    const reminderDate = calendarDateInZone(feed.expiresAt, timeZone)
    return renderCalendarFeed({
      calendarName: t('activities.calendarFeed.document.calendarName', '{club} · Vereino', { club: facts.name }),
      events,
      reminder: expiryReminderDue(feed.expiresAt, now)
        ? {
            feedId: feed.id,
            date: reminderDate,
            summary: t(
              'activities.calendarFeed.document.reminder',
              'Your calendar link ends on {date} — renew it in your profile',
              { date: reminderDate },
            ),
            description: t(
              'activities.calendarFeed.document.reminderDetails',
              'Open your profile in Vereino and reissue the calendar link, then add the new one to your calendar.',
            ),
            stamp: now,
          }
        : null,
    })
  })
  await markRead(em, feed, today)
  return body
}

/** `last_read_on`, at most once a club day, without touching `updated_at`; a failed write never fails the read. */
async function markRead(em: EntityManager, feed: CalendarFeed, today: CalendarDate): Promise<void> {
  if (feed.lastReadOn === today) return
  try {
    await em.nativeUpdate(
      CalendarFeed,
      {
        id: feed.id,
        tenantId: feed.tenantId,
        organizationId: feed.organizationId,
        $or: [{ lastReadOn: null }, { lastReadOn: { $ne: today } }],
      },
      { lastReadOn: today },
    )
  } catch (error: unknown) {
    logger.warn('The last read date of a calendar feed was not written', {
      tenantId: feed.tenantId,
      organizationId: feed.organizationId,
      errorName: error instanceof Error ? error.name : typeof error,
    })
  }
}
