// The entrant's e-mails and the organisers' in-app notices (open tournaments spec *Events, Jobs, Notifications*; #1112):
// an e-mail is enqueued in the transaction of the command that decides it (a rolled-back command sends nothing), with
// an idempotency key `open_events:<entryId>:<event>` so a retry sends one, and published after the commit. A raw token
// travels only as the delivery's secret. A notice body names the event, the category and, for a team, the team name —
// never a person or a child. A failed notice never undoes the write that caused it.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { buildBatchNotificationFromType } from '@open-mercato/core/modules/notifications/lib/notificationBuilder'
import { resolveNotificationService } from '@open-mercato/core/modules/notifications/lib/notificationService'
import { resolveSupportedLocale } from '@open-mercato/shared/lib/i18n/locale'
import { bareAddressKey, type DispatchService } from '@/modules/foundation'
import { clubEntriesHref, clubEntryHref } from '../lib/paths'
import notificationTypes from '../notifications'
import type { OpenEventsScope } from './directory'

const DISPATCH = 'foundationDispatch'

function dispatchService(container: AwilixContainer): DispatchService {
  return container.resolve<DispatchService>(DISPATCH)
}

/** The supported language of an entrant's e-mails: the form's, else the club's default. */
export function entrantLocale(requested: string | null | undefined, clubDefault: string): string {
  return resolveSupportedLocale(requested ?? undefined) ?? resolveSupportedLocale(clubDefault) ?? 'en'
}

export type EntrantMail = {
  entryId: string
  /** The template without its module prefix, e.g. `confirm_email`. */
  template: string
  /** The idempotency suffix: one e-mail per entry and event. */
  event: string
  params: Record<string, unknown>
  email: string
  locale: string
  /** A raw link token for the button (never a param). */
  token?: string
}

/** Enqueues an entrant e-mail in `em`'s transaction; the dispatch id to publish after commit, or null when sent. */
export async function enqueueEntrantMail(
  container: AwilixContainer,
  em: EntityManager,
  scope: OpenEventsScope,
  mail: EntrantMail,
): Promise<string | null> {
  const enqueued = await dispatchService(container).enqueue(
    em,
    {
      template: `open_events.${mail.template}`,
      params: mail.params,
      addresses: [{ email: mail.email, locale: mail.locale }],
      ...(mail.token ? { secrets: new Map([[bareAddressKey(mail.email), { token: mail.token }]]) } : {}),
      source: { module: 'open_events', type: 'open_events:open_event_entry', id: mail.entryId },
      idempotencyKey: `open_events:${mail.entryId}:${mail.event}`,
      actor: { userId: null, actingRole: 'system' },
    },
    { ...scope, scope: [{ kind: 'system_job' }], em },
  )
  return enqueued.created ? enqueued.dispatchId : null
}

/** Publishes committed dispatches; a failure is left to the dispatch sweeper. */
export async function publishDispatches(
  container: AwilixContainer,
  scope: OpenEventsScope,
  dispatchIds: ReadonlyArray<string | null>,
): Promise<void> {
  for (const dispatchId of dispatchIds) {
    if (dispatchId) await dispatchService(container).publish(dispatchId, scope)
  }
}

export type OrganiserNotice = {
  type: 'open_events.entry_new' | 'open_events.place_freed' | 'open_events.entry_withdrawn'
  userIds: readonly string[]
  /** The event, the category and (a team) the team name; never a person's name. */
  variables: { event: string; category: string; team?: string }
  sourceEntityType: string
  sourceEntityId: string
  linkHref: string
  groupKey: string
}

/** Sends one in-app notice to the organisers; false when nobody is to be told. */
export async function notifyOrganisers(
  container: AwilixContainer,
  scope: OpenEventsScope,
  notice: OrganiserNotice,
): Promise<boolean> {
  const type = notificationTypes.find((entry) => entry.type === notice.type)
  if (!type || notice.userIds.length === 0) return false
  const notification = buildBatchNotificationFromType(type, {
    recipientUserIds: [...notice.userIds],
    bodyVariables: { event: notice.variables.event, category: notice.variables.category },
    sourceEntityType: notice.sourceEntityType,
    sourceEntityId: notice.sourceEntityId,
    linkHref: notice.linkHref,
    groupKey: notice.groupKey,
  })
  await resolveNotificationService(container).createBatch(notification, scope)
  return true
}

export { clubEntriesHref, clubEntryHref }
