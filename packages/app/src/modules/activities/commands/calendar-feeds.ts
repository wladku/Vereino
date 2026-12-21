// The member's own calendar feed (calendar subscription feed spec *API, Command, and Error Contracts*, DD-CF01…DD-CF04;
// phase 1 #1827, phase 2 #1852): create, change, reissue and revoke — each on the caller's own row only (`self_user`
// of the session, in the session's tenant and organization), behind the instance switch `VEREINO_CALENDAR_FEEDS`. Not undoable. The raw
// token exists only in the result the route turns into the address; the action log holds the feed id, perspectives
// and options, never the address or the hash, and keeps no redo input (`replayable: false`; lesson
// `command-input-with-secrets-is-not-replayable`). Since phase 2 the `coach` perspective is accepted for a caller who
// holds `activities.coach` (else 403 `scope_denied`, REQ-CF03); the feed read checks the feature again on every read.
import { UniqueConstraintViolationException } from '@mikro-orm/core'
import type { EntityManager } from '@mikro-orm/postgresql'
import { registerCommand, type CommandHandler, type CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import type { ActingRole } from '@vereino/core'
import {
  assertSupportedLocale,
  authorizeScoped,
  foundationErrors,
  trustedScopeOf,
  type TargetLock,
} from '@/modules/foundation'
import { activitiesErrors } from '../api/errors'
import { CalendarFeed } from '../data/entities'
import { calendarFeedCreateSchema, calendarFeedUpdateSchema, calendarFeedVersionSchema } from '../data/validators'
import { calendarFeedsEnabled, normalizedPerspectives, type CalendarFeedPerspective } from '../lib/calendar-feed'
import {
  calendarFeedService,
  calendarFeedView,
  holdsCoachFeature,
  ownLiveFeed,
  type CalendarFeedView,
} from '../services/calendar-feeds'
import { inWriteTransaction } from './shared'

const RESOURCE_KIND = 'activities.calendar_feed'

type Scope = { tenantId: string; organizationId: string }

export type CalendarFeedCommandResult = Scope & {
  userId: string
  actingRole: ActingRole
  feed: CalendarFeedView
  /** Create and reissue only: the raw token, for the response's address. Never logged. */
  rawToken?: string
  /** Reissue: the revoked feed's id. */
  previousFeedId?: string
}

export type RevokeCalendarFeedResult = Scope & { userId: string; actingRole: ActingRole; feedId: string }

async function assertEnabled(): Promise<void> {
  if (!calendarFeedsEnabled(process.env)) await activitiesErrors.throw('calendar_feeds_disabled')
}

function sessionUser(ctx: CommandRuntimeContext): string {
  const userId = ctx.auth?.sub
  if (!userId) throw new Error('[internal] a calendar feed command needs a session user')
  return userId
}

/** The stored perspectives: 422 for an empty or unknown list; 403 `scope_denied` for `coach` without the feature. */
async function perspectivesOf(
  ctx: CommandRuntimeContext,
  scope: Scope,
  userId: string,
  values: readonly string[],
): Promise<CalendarFeedPerspective[]> {
  const perspectives = normalizedPerspectives(values)
  if (!perspectives) return activitiesErrors.throw('calendar_feed_perspectives_invalid', { field: 'perspectives' })
  if (perspectives.includes('coach') && !(await holdsCoachFeature(ctx.container, userId, scope))) {
    return foundationErrors.throw('scope_denied')
  }
  return perspectives
}

/** The session's tenant and organization; null fails closed in `authorizeScoped`. */
function sessionScope(ctx: CommandRuntimeContext): Scope | null {
  return trustedScopeOf(ctx)
}

/** The caller's live feed, row-locked; an expired one counts as none. */
function lockOwnFeed(ctx: CommandRuntimeContext) {
  return async (_parsed: unknown, em: EntityManager, lock: TargetLock): Promise<CalendarFeed | null> => {
    const scope = sessionScope(ctx)
    return scope ? ownLiveFeed(em, scope, sessionUser(ctx), lock) : null
  }
}

/** 404 `calendar_feed_not_found` before the lock when the caller has no live feed to change. */
async function assertOwnFeed(ctx: CommandRuntimeContext, em: EntityManager, userId: string): Promise<void> {
  const scope = sessionScope(ctx)
  if (scope && !(await ownLiveFeed(em, scope, userId))) await activitiesErrors.throw('calendar_feed_not_found')
}

function feedTarget(userId: string) {
  return (_parsed: unknown, entity: unknown, scope: Scope) => {
    const feed = entity as CalendarFeed | null
    return feed
      ? { id: feed.id, tenantId: feed.tenantId, organizationId: feed.organizationId, userId: feed.userId }
      : { id: userId, ...scope, userId }
  }
}

/** The live row that blocks a new one: an expired one is revoked first (the partial unique index counts it). */
async function clearBlockingFeed(em: EntityManager, scope: Scope, userId: string, now: Date): Promise<void> {
  const blocking = await em.findOne(CalendarFeed, { ...scope, userId, deletedAt: null })
  if (!blocking) return
  if (blocking.expiresAt.getTime() > now.getTime()) await activitiesErrors.throw('calendar_feed_exists')
  blocking.deletedAt = now
  blocking.updatedAt = now
  await em.flush()
}

async function issueFeed(
  ctx: CommandRuntimeContext,
  em: EntityManager,
  scope: Scope,
  userId: string,
  fields: { perspectives: CalendarFeedPerspective[]; showPlace: boolean; showFirstNames: boolean; locale: string },
): Promise<{ feed: CalendarFeed; rawToken: string }> {
  try {
    const { link, rawToken } = await calendarFeedService(ctx.container).issue(
      em,
      { userId, ...fields, lastReadOn: null },
      scope,
    )
    return { feed: link, rawToken }
  } catch (error: unknown) {
    // A double tap: the other request created the feed.
    if (error instanceof UniqueConstraintViolationException) return activitiesErrors.throw('calendar_feed_exists')
    throw error
  }
}

async function feedLog(
  key: string,
  fallback: string,
  result: Scope & { userId: string; actingRole: ActingRole },
  resourceId: string,
  context: Record<string, unknown>,
) {
  const { translate } = await resolveTranslations()
  return {
    actionLabel: translate(key, fallback),
    resourceKind: RESOURCE_KIND,
    resourceId,
    tenantId: result.tenantId,
    organizationId: result.organizationId,
    relatedResourceKind: 'auth.user',
    relatedResourceId: result.userId,
    context: { actingRole: result.actingRole, ...context },
    replayable: false,
  }
}

function optionsContext(feed: CalendarFeedView): Record<string, unknown> {
  return {
    perspectives: feed.perspectives,
    showPlace: feed.showPlace,
    showFirstNames: feed.showFirstNames,
    locale: feed.locale,
  }
}

/** `activities.calendar_feed.create`: a first feed of the caller in the club; 409 while one is live. */
const createCommand: CommandHandler<Record<string, unknown>, CalendarFeedCommandResult> = {
  id: 'activities.calendar_feed.create',
  isUndoable: false,
  async execute(rawInput, ctx) {
    await assertEnabled()
    const userId = sessionUser(ctx)
    const now = new Date()
    const requested = calendarFeedCreateSchema.parse(rawInput)
    const locale = await assertSupportedLocale(requested.locale ?? (await resolveTranslations()).locale)
    return inWriteTransaction(ctx, 'activities.calendar_feed.create', async (em) => {
      const authorized = await authorizeScoped(
        {
          input: calendarFeedCreateSchema,
          resourceKind: RESOURCE_KIND,
          allowedKinds: ['self_user'],
          resolveTarget: feedTarget(userId),
          lock: 'none',
          scopeSource: { marker: true },
        },
        rawInput,
        ctx,
        em,
      )
      const scope = { tenantId: authorized.tenantId, organizationId: authorized.organizationId }
      const perspectives = await perspectivesOf(ctx, scope, userId, authorized.parsed.perspectives)
      await clearBlockingFeed(em, scope, userId, now)
      const { feed, rawToken } = await issueFeed(ctx, em, scope, userId, {
        perspectives,
        showPlace: authorized.parsed.showPlace ?? false,
        showFirstNames: authorized.parsed.showFirstNames ?? false,
        locale,
      })
      return { ...scope, userId, actingRole: authorized.actingRole, feed: calendarFeedView(feed), rawToken }
    })
  },
  buildLog: ({ result }) =>
    feedLog('activities.audit.calendarFeed.create', 'Turn on the calendar feed', result, result.feed.id, {
      ...optionsContext(result.feed),
    }),
}

/** `activities.calendar_feed.update`: the perspectives, the options and the locale of the caller's live feed. */
const updateCommand: CommandHandler<Record<string, unknown>, CalendarFeedCommandResult> = {
  id: 'activities.calendar_feed.update',
  isUndoable: false,
  async execute(rawInput, ctx) {
    await assertEnabled()
    const userId = sessionUser(ctx)
    const requested = calendarFeedUpdateSchema.parse(rawInput)
    const locale = await assertSupportedLocale(requested.locale)
    return inWriteTransaction(ctx, 'activities.calendar_feed.update', async (em) => {
      await assertOwnFeed(ctx, em, userId)
      const authorized = await authorizeScoped(
        {
          input: calendarFeedUpdateSchema,
          resourceKind: RESOURCE_KIND,
          allowedKinds: ['self_user'],
          loadTarget: lockOwnFeed(ctx),
          resolveTarget: feedTarget(userId),
          expectedUpdatedAt: (parsed) => parsed.updatedAt,
          scopeSource: { marker: true },
        },
        rawInput,
        ctx,
        em,
      )
      const feed = authorized.entity as CalendarFeed
      feed.perspectives = await perspectivesOf(
        ctx,
        { tenantId: authorized.tenantId, organizationId: authorized.organizationId },
        userId,
        authorized.parsed.perspectives,
      )
      feed.showPlace = authorized.parsed.showPlace
      feed.showFirstNames = authorized.parsed.showFirstNames
      feed.locale = locale
      feed.updatedAt = new Date()
      await em.flush()
      return {
        tenantId: authorized.tenantId,
        organizationId: authorized.organizationId,
        userId,
        actingRole: authorized.actingRole,
        feed: calendarFeedView(feed),
      }
    })
  },
  buildLog: ({ result }) =>
    feedLog('activities.audit.calendarFeed.update', 'Change the calendar feed', result, result.feed.id, {
      ...optionsContext(result.feed),
    }),
}

/** `activities.calendar_feed.reissue`: the old feed revoked and a new one issued with its options, in one transaction. */
const reissueCommand: CommandHandler<Record<string, unknown>, CalendarFeedCommandResult> = {
  id: 'activities.calendar_feed.reissue',
  isUndoable: false,
  async execute(rawInput, ctx) {
    await assertEnabled()
    const userId = sessionUser(ctx)
    calendarFeedVersionSchema.parse(rawInput)
    return inWriteTransaction(ctx, 'activities.calendar_feed.reissue', async (em) => {
      await assertOwnFeed(ctx, em, userId)
      const authorized = await authorizeScoped(
        {
          input: calendarFeedVersionSchema,
          resourceKind: RESOURCE_KIND,
          allowedKinds: ['self_user'],
          loadTarget: lockOwnFeed(ctx),
          resolveTarget: feedTarget(userId),
          expectedUpdatedAt: (parsed) => parsed.updatedAt,
          scopeSource: { marker: true },
        },
        rawInput,
        ctx,
        em,
      )
      const old = authorized.entity as CalendarFeed
      const now = new Date()
      old.deletedAt = now
      old.updatedAt = now
      await em.flush()
      const scope = { tenantId: authorized.tenantId, organizationId: authorized.organizationId }
      const { feed, rawToken } = await issueFeed(ctx, em, scope, userId, {
        perspectives: old.perspectives as CalendarFeedPerspective[],
        showPlace: old.showPlace,
        showFirstNames: old.showFirstNames,
        locale: old.locale,
      })
      return {
        ...scope,
        userId,
        actingRole: authorized.actingRole,
        feed: calendarFeedView(feed),
        rawToken,
        previousFeedId: old.id,
      }
    })
  },
  buildLog: ({ result }) =>
    feedLog('activities.audit.calendarFeed.reissue', 'Reissue the calendar feed link', result, result.feed.id, {
      previousFeedId: result.previousFeedId,
    }),
}

/** `activities.calendar_feed.revoke`: the caller's live feed revoked; its address answers 404 at once. */
const revokeCommand: CommandHandler<Record<string, unknown>, RevokeCalendarFeedResult> = {
  id: 'activities.calendar_feed.revoke',
  isUndoable: false,
  async execute(rawInput, ctx) {
    await assertEnabled()
    const userId = sessionUser(ctx)
    calendarFeedVersionSchema.parse(rawInput)
    return inWriteTransaction(ctx, 'activities.calendar_feed.revoke', async (em) => {
      await assertOwnFeed(ctx, em, userId)
      const authorized = await authorizeScoped(
        {
          input: calendarFeedVersionSchema,
          resourceKind: RESOURCE_KIND,
          allowedKinds: ['self_user'],
          loadTarget: lockOwnFeed(ctx),
          resolveTarget: feedTarget(userId),
          expectedUpdatedAt: (parsed) => parsed.updatedAt,
          scopeSource: { marker: true },
        },
        rawInput,
        ctx,
        em,
      )
      const feed = authorized.entity as CalendarFeed
      const now = new Date()
      feed.deletedAt = now
      feed.updatedAt = now
      await em.flush()
      return {
        tenantId: authorized.tenantId,
        organizationId: authorized.organizationId,
        userId,
        actingRole: authorized.actingRole,
        feedId: feed.id,
      }
    })
  },
  buildLog: ({ result }) =>
    feedLog('activities.audit.calendarFeed.revoke', 'Turn off the calendar feed', result, result.feedId, {}),
}

registerCommand(createCommand)
registerCommand(updateCommand)
registerCommand(reissueCommand)
registerCommand(revokeCommand)
