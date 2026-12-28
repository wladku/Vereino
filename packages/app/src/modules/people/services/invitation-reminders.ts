// The daily `people:invitation-reminders` job's work for one club (family invitations spec phase 3, REQ-FI05,
// DD-FI05, DD-FI07, DD-FI08, DD-FI10, Q-FI05; #1848). For each guardian on the club-wide pending list
// (`listPendingFamilies` with the club reach: an active guardian of an active child in a live group, whose account is
// still invited) it decides with `lib/invitation-reminders.ts` and, when due, in one transaction per guardian:
//   1. issues a fresh personal invitation link (`issueInvitationLink`, 7 days; earlier links of the person, such as the
//      unstarted link of the first invitation e-mail that does not hold the reminder back (#2049), are revoked as
//      before), with no author (`created_by_user_id` null: issued by the job, Q-FI05);
//   2. enqueues one e-mail dispatch `people.invitation_reminder` to the guardian with the raw token as the delivery's
//      secret and the key `people:invitation-reminder:{personId}`; the unique `(organization_id, idempotency_key)`
//      index makes a second attempt a no-op even under a race, and the transaction then rolls the link back.
// The dispatch is published after the commit. A guardian's failure is counted and retried by the next run (inside the
// window). Without `send` (a dry run, or the production switch off) it only counts. Nothing here logs a name, an
// address or a token.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { CommandRuntimeContext } from '@open-mercato/shared/lib/commands'
import { calendarDateInZone, type CalendarDate, type Recipient } from '@vereino/core'
import { accountView, type DispatchService } from '@/modules/foundation'
import { InvitationLink } from '../data/entities'
import { INVITATION_REMINDER_TEMPLATE, type InvitationReminderParams } from '../emails/templates'
import { invitationReminderDecision, invitationReminderKey, liveLinkHoldsReminder } from '../lib/invitation-reminders'
import { createContactResolver } from './audience'
import { clubSettings, type ClubScope } from './club-clock'
import { clubOfScope, issueInvitationLink, listPendingFamilies, type PendingFamily } from './invitation-links'

const FOUNDATION_DISPATCH = 'foundationDispatch'

export type InvitationRemindersCounts = {
  /** Reminders sent (or, without sending, due and not sent before). */
  reminded: number
  /** Guardians reminded before (the dispatch key exists). */
  skippedSent: number
  /** Guardians invited fewer than N or more than N + 14 days ago. */
  skippedOutsideWindow: number
  /** Guardians who hold a live personal invitation link. */
  skippedLiveLink: number
  /** Guardians whose reminder failed this run; the next run retries them inside the window. */
  failed: number
}

export type InvitationRemindersRun = {
  /** The club setting N (`invitation_reminder_days`); 0 sends nothing. */
  days: number
  counts: InvitationRemindersCounts
}

type Options = {
  now: Date
  today: CalendarDate
  /** False for a dry run or while `VEREINO_INVITATION_REMINDERS` is not `on`: count only. */
  send: boolean
  onFailure: (error: unknown) => void
}

/** Rolls the link back when the dispatch key was already used (a concurrent run won the race). */
class AlreadyReminded extends Error {}

type LiveLink = { createdAt: Date; usedCount: number }

/**
 * The live (unrevoked, unexpired) personal invitation link of each person among `personIds` that holds one; only the
 * newest link of a person works (REQ-IL05), so the newest live one is kept.
 */
async function liveLinksOf(
  em: EntityManager,
  scope: ClubScope,
  personIds: readonly string[],
  now: Date,
): Promise<Map<string, LiveLink>> {
  const live = new Map<string, LiveLink>()
  if (personIds.length === 0) return live
  const rows = await em.find(
    InvitationLink,
    { ...scope, personId: { $in: [...personIds] }, revokedAt: null, deletedAt: null, expiresAt: { $gt: now } },
    { fields: ['id', 'personId', 'createdAt', 'usedCount'], orderBy: { createdAt: 'asc' } },
  )
  for (const row of rows) live.set(row.personId, { createdAt: row.createdAt, usedCount: row.usedCount })
  return live
}

/** What one guardian's reminder came to: sent, no address to send to, or already sent by a concurrent run. */
type RemindOutcome = 'sent' | 'no_address' | 'already_sent'

/** Sends the reminder of one guardian: the link and the dispatch in one transaction, then the publish. */
async function remind(
  ctx: CommandRuntimeContext,
  scope: ClubScope,
  family: PendingFamily,
  clubName: string,
  now: Date,
): Promise<RemindOutcome> {
  const container = ctx.container
  const em = container.resolve<EntityManager>('em').fork()
  const context = { container, ...scope, scope: [{ kind: 'system_job' as const }] }
  const contacts = await createContactResolver().contacts([family.personId], { ...context, em })
  const contact = contacts.find((row) => row.personId === family.personId)
  if (!contact?.userId) return 'no_address'
  // The invitation went to the login e-mail; the contact e-mail of the person wins when it is set.
  const email = contact.email ?? (await accountView(container, scope, contact.userId, em)).email
  if (!email) return 'no_address'
  const dispatch = container.resolve<DispatchService>(FOUNDATION_DISPATCH)
  const recipient: Recipient = {
    personId: family.personId,
    userId: null,
    email,
    locale: contact.locale,
    reasons: ['direct'],
    channels: ['email'],
  }
  const params: InvitationReminderParams = { clubName }
  let dispatchId: string
  try {
    dispatchId = await em.transactional(async (tx) => {
      const { rawToken } = await issueInvitationLink(
        container,
        tx,
        scope,
        { personId: family.personId, userId: contact.userId as string, createdByUserId: null },
        now,
      )
      const enqueued = await dispatch.enqueue(
        tx,
        {
          template: INVITATION_REMINDER_TEMPLATE,
          params,
          recipients: [recipient],
          source: { module: 'people', type: 'people:invitation_reminder', id: family.personId },
          idempotencyKey: invitationReminderKey(family.personId),
          secrets: new Map([[family.personId, { token: rawToken }]]),
          actor: { userId: null, actingRole: 'system' },
        },
        { ...context, em: tx },
      )
      if (!enqueued.created) throw new AlreadyReminded()
      return enqueued.dispatchId
    })
  } catch (error: unknown) {
    if (error instanceof AlreadyReminded) return 'already_sent'
    throw error
  }
  await dispatch.publish(dispatchId, scope)
  return 'sent'
}

/** Runs the reminders of one club on `today`; without `send` only counts. */
export async function runInvitationReminders(
  ctx: CommandRuntimeContext,
  scope: ClubScope,
  options: Options,
): Promise<InvitationRemindersRun> {
  const counts: InvitationRemindersCounts = {
    reminded: 0,
    skippedSent: 0,
    skippedOutsideWindow: 0,
    skippedLiveLink: 0,
    failed: 0,
  }
  const container = ctx.container
  const settings = await clubSettings(container, scope)
  const days = settings.invitationReminderDays
  if (days <= 0) return { days, counts }
  const families = (await listPendingFamilies(container, scope, { kind: 'club' }, {}, options.now)).filter(
    (family) => family.invitedAt !== null,
  )
  if (families.length === 0) return { days, counts }
  const em = container.resolve<EntityManager>('em').fork()
  const dispatch = container.resolve<DispatchService>(FOUNDATION_DISPATCH)
  const personIds = families.map((family) => family.personId)
  const [sent, liveLinks] = await Promise.all([
    dispatch.existingKeys(personIds.map(invitationReminderKey), scope),
    liveLinksOf(em, scope, personIds, options.now),
  ])
  let clubName: string | null = null
  for (const family of families) {
    const decision = invitationReminderDecision({
      days,
      invitedOn: calendarDateInZone(new Date(family.invitedAt as string), settings.timezone),
      today: options.today,
      reminded: sent.has(invitationReminderKey(family.personId)),
      liveLink: liveLinkHoldsReminder(liveLinks.get(family.personId) ?? null, new Date(family.invitedAt as string)),
    })
    if (!decision.due) {
      if (decision.reason === 'sent') counts.skippedSent += 1
      else if (decision.reason === 'live_link') counts.skippedLiveLink += 1
      else counts.skippedOutsideWindow += 1
      continue
    }
    if (!options.send) {
      counts.reminded += 1
      continue
    }
    try {
      clubName ??= (await clubOfScope(container, scope, em)).name
      const outcome = await remind(ctx, scope, family, clubName, options.now)
      if (outcome === 'sent') counts.reminded += 1
      else if (outcome === 'already_sent') counts.skippedSent += 1
      else counts.failed += 1
    } catch (error: unknown) {
      counts.failed += 1
      options.onFailure(error)
    }
  }
  return { days, counts }
}
