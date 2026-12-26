// The club name in in-app notification titles (guardian account spec phase 5, DD-GA12, REQ-GA08; #1143). Foundation
// never imports `account_links`: that module registers the optional hook `foundation.clubTitle`, which answers, for
// the recipients of one notification batch in one club, which of them hold a linked account and the club's short
// name — an own-club read only. `createClubNotificationBatch` is how every Vereino notification is created: it splits
// the batch (`lib/club-title.ts`) and creates each part through the platform service. Without the hook, or when it
// fails, nobody gets the prefix: a notice without a club name beats a lost notice.
import type { AwilixContainer } from 'awilix'
import type { Notification } from '@open-mercato/core/modules/notifications/data/entities'
import type { CreateBatchNotificationInput } from '@open-mercato/core/modules/notifications/data/validators'
import {
  resolveNotificationService,
  type CreateBatchNotificationOptions,
  type NotificationServiceContext,
} from '@open-mercato/core/modules/notifications/lib/notificationService'
import { createLogger } from '@open-mercato/shared/lib/logger'
import type { VocabularyId } from '@vereino/core'
import { inAppOnly, splitByClubTitle, type ClubTitlePrefix } from '../lib/club-title'
import { withVocabularyKeys } from '../lib/notification-vocabulary'
import { catalogueHas } from './vocabulary'

/** DI token of the hook (optional; read with `hasRegistration`). */
export const CLUB_TITLE_TOKEN = 'foundation.clubTitle'

export type ClubTitleScope = { tenantId: string; organizationId: string }

export type ClubTitleHook = {
  /** Of `userIds` (users of the scope's club), the ones with a linked account, and the club's short name. */
  linkedRecipients(userIds: readonly string[], scope: ClubTitleScope): Promise<ClubTitlePrefix>
}

const logger = createLogger('foundation').child({ component: 'club-title' })

/** The `{club}: ` prefix of a batch's recipients, or null (no hook, no club scope, nobody linked, or a failing hook). */
export async function clubTitlePrefix(
  container: AwilixContainer,
  userIds: readonly string[],
  scope: { tenantId?: string | null; organizationId?: string | null },
): Promise<ClubTitlePrefix | null> {
  if (userIds.length === 0 || !scope.tenantId || !scope.organizationId) return null
  if (!container.hasRegistration(CLUB_TITLE_TOKEN)) return null
  try {
    const hook = container.resolve<ClubTitleHook>(CLUB_TITLE_TOKEN)
    const prefix = await hook.linkedRecipients(userIds, {
      tenantId: scope.tenantId,
      organizationId: scope.organizationId,
    })
    return prefix.userIds.length > 0 ? prefix : null
  } catch (error: unknown) {
    logger.warn('Club title lookup failed; notifications go out without the club name', {
      code: 'foundation.club_title.lookup_failed',
      error: error instanceof Error ? error.name : 'unknown',
    })
    return null
  }
}

/**
 * `notificationService.createBatch` with the club name in front of the title for linked recipients (DD-GA12): one call
 * for the others, unchanged, and one with the club title key. With a `vocabulary` (section vocabulary spec DD-SV06,
 * #1683; from `messageVocabulary`), each part stores the variant keys of its title and body where the catalogues hold
 * them, after the club title is chosen. Every part is sent to the in-app channel only (`inAppOnly`, AC-M04, #1977): a
 * stored e-mail override of the type never makes the platform e-mail a Vereino notice. Returns every notification
 * created.
 */
export async function createClubNotificationBatch(
  container: AwilixContainer,
  input: CreateBatchNotificationInput,
  ctx: NotificationServiceContext,
  options?: CreateBatchNotificationOptions,
  vocabulary?: VocabularyId | null,
): Promise<Notification[]> {
  const prefix = await clubTitlePrefix(container, input.recipientUserIds, ctx)
  const service = resolveNotificationService(container)
  const has = vocabulary ? await catalogueHas() : null
  const created: Notification[] = []
  for (const part of splitByClubTitle(input, prefix)) {
    const worded = has ? withVocabularyKeys(part, vocabulary, has) : part
    created.push(...(await service.createBatch(inAppOnly(worded), ctx, options)))
  }
  return created
}
