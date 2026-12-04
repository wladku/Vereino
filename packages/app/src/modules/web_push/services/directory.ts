// What `web_push` reads outside its own tables (web push spec *Architecture* → Module boundaries; #1123): the club's
// time zone and language from `club_core`, one session's start through `activities`' optional contract
// `activities.occurrenceFacts` (used instead of a new helper: it already answers a session's start in the caller's
// organization), and the platform notification by id in its own tenant and organization. Read only.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { findOneWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import { Notification } from '@open-mercato/core/modules/notifications/data/entities'
import type { ClubCoreSettingsService } from '../../club_core/services/settings'

export type WebPushScope = { tenantId: string; organizationId: string }

const CLUB_CORE_SETTINGS = 'clubCoreSettings'
const OCCURRENCE_FACTS = 'activities.occurrenceFacts'

type OccurrenceFactsReader = {
  occurrences(
    scope: WebPushScope,
    ids: readonly string[],
    em?: EntityManager,
  ): Promise<Map<string, { startAt: string }>>
}

/** The club's time zone and default language; `Europe/Warsaw` and `pl` when `club_core` cannot answer. */
export async function clubFacts(
  container: AwilixContainer,
  scope: WebPushScope,
): Promise<{ timeZone: string; locale: string }> {
  if (!container.hasRegistration(CLUB_CORE_SETTINGS)) return { timeZone: 'Europe/Warsaw', locale: 'pl' }
  const settings = await container.resolve<ClubCoreSettingsService>(CLUB_CORE_SETTINGS).get(scope)
  return { timeZone: settings.values.timezone, locale: settings.values.defaultLocale }
}

/** The start of a session in the organization, or null (unknown id, another club, `activities` absent). */
export async function occurrenceStart(
  container: AwilixContainer,
  scope: WebPushScope,
  occurrenceId: string,
): Promise<Date | null> {
  if (!container.hasRegistration(OCCURRENCE_FACTS)) return null
  const facts = await container.resolve<OccurrenceFactsReader>(OCCURRENCE_FACTS).occurrences(scope, [occurrenceId])
  const startAt = facts.get(occurrenceId)?.startAt
  return startAt ? new Date(startAt) : null
}

export type StoredNotification = {
  id: string
  tenantId: string
  organizationId: string | null
  recipientUserId: string
  type: string
  titleKey: string | null
  status: string
  readAt: Date | null
  createdAt: Date
  titleVariables: Record<string, unknown> | null
  bodyVariables: Record<string, unknown> | null
  linkHref: string | null
  sourceEntityType: string | null
  sourceEntityId: string | null
}

/** The platform notification by id in the given tenant and organization, or null. */
export async function readNotification(
  em: EntityManager,
  id: string,
  scope: { tenantId: string; organizationId: string | null },
): Promise<StoredNotification | null> {
  const row = (await findOneWithDecryption(
    em,
    Notification,
    { id, tenantId: scope.tenantId, organizationId: scope.organizationId },
    undefined,
    { tenantId: scope.tenantId, organizationId: scope.organizationId, encryptionService: null },
  )) as unknown as StoredNotification | null
  return row ?? null
}

/** Whether the notification was read (or dismissed, actioned or deleted) — its push is no longer worth sending. */
export function notificationSeen(notification: StoredNotification | null): boolean {
  return !notification || notification.status !== 'unread' || notification.readAt !== null
}
