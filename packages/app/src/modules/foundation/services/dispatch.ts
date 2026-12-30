// P-30 dispatch (foundation III REQ-M02, REQ-M03, DD-M02…DD-M04, DD-M08): every outbound message of a Vereino module.
// The caller enqueues inside its own command transaction (one dispatch per idempotency key, one delivery per recipient
// and channel, secrets encrypted on the e-mail rows), publishes from its post-commit side effects, and the worker
// `foundation:dispatch-deliver` delivers at least once. Jobs carry ids and the trusted scope only.
import { randomUUID } from 'node:crypto'
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { createModuleQueue, type Queue } from '@open-mercato/queue'
import { findWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import { createLogger } from '@open-mercato/shared/lib/logger'
import { getTelemetryRuntime } from '@open-mercato/shared/lib/telemetry/runtime'
import type { ActingRole, AudienceReason, AudienceSpec, Recipient, RecipientChannel, VocabularyId } from '@vereino/core'
import { foundationErrors } from '../api/errors'
import { Delivery, Dispatch } from '../data/entities'
import { deliveryEmail } from '../encryption'
import {
  clubEmailBacklogUntil,
  deliveryCountsOf,
  lockDispatchKey,
  markPublished,
  paceEmailDeliveries,
  queuedDeliveriesOf,
  type DispatchScope,
} from '../data/queries'
import {
  chunk,
  paceClubEmails,
  planAddressDeliveries,
  planDeliveries,
  type BareAddress,
  type DeliveryStatus,
  type FailureCode,
  type SkipReason,
} from '../lib/dispatch-rules'
import { isOptOutAvailable } from '../lib/email-templates'
import { paramsWithVocabulary } from '../lib/notification-vocabulary'
import { contactResolver, resolveAudience, type AudienceContext } from './audience'
import { resolveEmailTemplate } from './email-templates'

const logger = createLogger('foundation').child({ component: 'dispatch' })

/** The queue of `foundation:dispatch-deliver` (concurrency 5). */
export const DISPATCH_QUEUE = 'foundation-dispatch'

/** A delivery job: one e-mail delivery, or the in-app deliveries of one dispatch — ids and the scope the server wrote. */
export type DispatchJob =
  | { deliveryId: string; tenantId: string; organizationId: string }
  | { dispatchId: string; tenantId: string; organizationId: string }

let dispatchQueue: Queue<DispatchJob> | null = null

/** The process-wide queue (`QUEUE_STRATEGY` local or async), created once. */
export function getDispatchQueue(): Queue<DispatchJob> {
  dispatchQueue ??= createModuleQueue<DispatchJob>(DISPATCH_QUEUE, { concurrency: 5 })
  return dispatchQueue
}

export type DispatchRequest = {
  /** A registered template id (`vereino.emailTemplate.<id>`). */
  template: string
  /** Params common to every recipient, validated with the template's schema; ids and the club text it needs. */
  params: unknown
  /** The recipients, already resolved (e.g. by the composer's preview); otherwise `audience` is resolved here. */
  recipients?: readonly Recipient[]
  audience?: AudienceSpec
  /** Bare addresses without a person record (a guest's request e-mails), e-mail only; added to the recipients. */
  addresses?: readonly BareAddress[]
  /** Person ids to drop from a resolved `audience` (the author). */
  exclude?: readonly string[]
  /** The record that caused the message, e.g. `{ module: 'communication', type: 'communication:thread_message', id }`. */
  source: { module: string; type: string; id: string }
  /** One dispatch per key and organization, e.g. `communication:thread:${messageId}` or `…:${eventId}`. */
  idempotencyKey: string
  /**
   * Per-recipient secret params (a raw link token), attached to the e-mail delivery only (DD-M04): by person id, or by
   * `bareAddressKey(email)` for a bare address.
   */
  secrets?: ReadonlyMap<string, Record<string, unknown>>
  /** From `authorizeScoped`: the acting user (null for a job) and the acting role. */
  actor: { userId: string | null; actingRole: ActingRole }
  /**
   * The words for people of the message (section vocabulary spec REQ-SV08, #1683; from `messageVocabulary`): the
   * e-mail and its in-app notice use the variants of this vocabulary. Absent or null: today's words.
   */
  vocabulary?: VocabularyId | null
}

export type EnqueueResult = { dispatchId: string; created: boolean }

/** A delivery as a staff list shows it: never the address or a secret (DD-M09). */
export type DeliveryView = {
  id: string
  personId: string | null
  name: string | null
  channel: RecipientChannel
  reasons: AudienceReason[]
  status: DeliveryStatus
  skipReason: SkipReason | null
  failureCode: FailureCode | null
  attempts: number
  lastAttemptAt: string | null
}

export type PagedDeliveries = {
  items: DeliveryView[]
  total: number
  page: number
  pageSize: number
  totalPages: number
}

/** A 500 with a fingerprint for a programming error (an unknown template, a template class that cannot be sent). */
function internalError(fingerprint: string, message: string): Error {
  const error = Object.assign(new Error(`[internal] ${message}`), { fingerprint })
  getTelemetryRuntime()?.reportError(error, { module: 'foundation', code: fingerprint })
  return error
}

/**
 * Writes the dispatch and its deliveries with the caller's transactional `em` (REQ-M02). A repeated key returns the
 * first dispatch and writes nothing. Refuses an unknown template (500 `foundation.dispatch.unknown_template`), a
 * `preferences` template (500 `foundation.dispatch.optout_unavailable`, Q15 = B) and params that fail the template's
 * schema (422 `dispatch_params_invalid`). Nothing is sent before the caller commits and calls `publish`.
 */
export async function enqueueDispatch(
  em: EntityManager,
  request: DispatchRequest,
  ctx: AudienceContext,
): Promise<EnqueueResult> {
  if (!em.isInTransaction()) throw new Error('[internal] dispatch.enqueue must run inside the caller’s transaction')
  const template = resolveEmailTemplate(ctx.container, request.template)
  if (!template) {
    throw internalError('foundation.dispatch.unknown_template', `unknown e-mail template ${request.template}`)
  }
  if (!isOptOutAvailable(template.optOut)) {
    throw internalError(
      'foundation.dispatch.optout_unavailable',
      `e-mail template ${template.id} needs an opt-out mechanism that does not exist yet`,
    )
  }
  const parsed = template.params.safeParse(request.params)
  if (!parsed.success) return foundationErrors.throw('dispatch_params_invalid')

  const scope = { tenantId: ctx.tenantId, organizationId: ctx.organizationId }
  await lockDispatchKey(em, scope.organizationId, request.idempotencyKey)
  const existing = await em.findOne(Dispatch, { ...scope, idempotencyKey: request.idempotencyKey }, { fields: ['id'] })
  if (existing) return { dispatchId: existing.id, created: false }

  const recipients =
    request.recipients ??
    (request.audience
      ? (await resolveAudience(request.audience, { ...ctx, em }, { exclude: request.exclude })).recipients
      : [])
  const addresses = request.addresses ?? []
  const rows = [...planDeliveries(recipients, request.secrets), ...planAddressDeliveries(addresses, request.secrets)]
  const skipped = rows.filter((row) => row.status === 'skipped').length
  const dispatch = em.create(Dispatch, {
    id: randomUUID(),
    ...scope,
    templateId: template.id,
    sourceModule: request.source.module,
    sourceType: request.source.type,
    sourceId: request.source.id,
    idempotencyKey: request.idempotencyKey,
    audience: request.audience ? { kind: request.audience.kind, ids: [...(request.audience.ids ?? [])] } : null,
    params: JSON.stringify(paramsWithVocabulary(parsed.data, request.vocabulary)),
    actorUserId: request.actor.userId,
    actingRole: request.actor.actingRole,
    recipientCount: recipients.length + addresses.length,
    skippedCount: skipped,
    // Nothing to deliver (every recipient unreachable): the dispatch is final at once.
    status: skipped === rows.length ? 'done' : 'queued',
  })
  em.persist(dispatch)
  for (const row of rows) {
    em.persist(
      em.create(Delivery, {
        ...scope,
        dispatchId: dispatch.id,
        personId: row.personId,
        userId: row.userId,
        channel: row.channel,
        email: row.email,
        // Present (null) so the platform's encryption fills the lookup hash of the address on insert.
        emailHash: null,
        locale: row.locale,
        reasons: row.reasons,
        status: row.status,
        skipReason: row.skipReason,
        secretParams: row.secret ? JSON.stringify(row.secret) : null,
      }),
    )
  }
  await em.flush()
  return { dispatchId: dispatch.id, created: true }
}

/** A paced job waits this much past its row's due time, so a database clock a little behind never finds it early. */
const PACED_JOB_SLACK_MS = 250

/**
 * Enqueues one job per e-mail delivery of a club at the club's pace (many-clubs spec DD-M10, #633): the send times
 * follow the club's queued mail (`paceClubEmails`, 2 per second per club) and become each job's delay; on `publish` they
 * are also written on the rows, so the sweeper does not republish them early. The sweeper's republish (`writeRows`
 * false) only spreads its jobs: the rows stay due for the jobs already queued. Another club's mail is enqueued without
 * waiting behind them.
 */
export async function enqueuePacedEmails(
  em: EntityManager,
  queue: Queue<DispatchJob>,
  scope: DispatchScope,
  deliveryIds: readonly string[],
  writeRows = true,
): Promise<void> {
  if (deliveryIds.length === 0) return
  const delays = paceClubEmails(deliveryIds.length, Date.now(), await clubEmailBacklogUntil(em, scope))
  const rows = deliveryIds.map((id, index) => ({ id, delayMs: delays[index] }))
  if (writeRows) await paceEmailDeliveries(em, scope, rows)
  for (const batch of chunk(rows, 100)) {
    await Promise.all(
      batch.map((row) =>
        queue.enqueue(
          { deliveryId: row.id, ...scope },
          row.delayMs > 0 ? { delayMs: row.delayMs + PACED_JOB_SLACK_MS } : undefined,
        ),
      ),
    )
  }
}

/**
 * Enqueues the jobs of a committed dispatch: one per queued e-mail delivery and one for its in-app deliveries. A
 * failure is logged and left to the sweeper (`foundation:dispatch-sweep`), never thrown into the caller's response.
 */
export async function publishDispatch(
  container: AwilixContainer,
  dispatchId: string,
  callerScope: DispatchScope,
): Promise<void> {
  // The jobs carry the scope and the worker parses them strictly: a caller's object with more keys (a command result)
  // would make every job "malformed" and skipped (lesson `dispatch-publish-takes-only-the-scope`; #1529, #2101).
  const scope: DispatchScope = { tenantId: callerScope.tenantId, organizationId: callerScope.organizationId }
  try {
    const em = container.resolve<EntityManager>('em').fork()
    const { emailIds, hasInApp } = await queuedDeliveriesOf(em, scope, dispatchId)
    const queue = getDispatchQueue()
    if (hasInApp) await queue.enqueue({ dispatchId, ...scope })
    await enqueuePacedEmails(em, queue, scope, emailIds)
    await markPublished(em, scope, dispatchId)
  } catch (error: unknown) {
    logger.warn('Dispatch publish failed; the sweeper will resume it', { dispatchId, err: error })
  }
}

/**
 * The deliveries of one dispatch for a staff status list (`DeliveryStatusList`), problems (failed or skipped) only on
 * request; names come from the contact resolver, addresses never leave the row.
 */
export async function deliveriesOf(
  dispatchId: string,
  page: { page?: number; pageSize?: number; problemsOnly?: boolean },
  ctx: AudienceContext,
): Promise<PagedDeliveries> {
  const pageSize = Math.min(Math.max(page.pageSize ?? 50, 1), 100)
  const pageNo = Math.max(page.page ?? 1, 1)
  const em = ctx.em ?? ctx.container.resolve<EntityManager>('em').fork()
  const scope = { tenantId: ctx.tenantId, organizationId: ctx.organizationId }
  const where = {
    ...scope,
    dispatchId,
    ...(page.problemsOnly ? { status: { $in: ['failed', 'skipped'] as DeliveryStatus[] } } : {}),
  }
  const [rows, total] = await em.findAndCount(Delivery, where, {
    fields: [
      'id',
      'personId',
      'channel',
      'reasons',
      'status',
      'skipReason',
      'failureCode',
      'attempts',
      'sentAt',
      'failedAt',
      'updatedAt',
    ],
    orderBy: { personId: 'asc', channel: 'asc' },
    limit: pageSize,
    offset: (pageNo - 1) * pageSize,
  })
  const personIds = [...new Set(rows.flatMap((row) => (row.personId ? [row.personId] : [])))]
  const names = new Map(
    (personIds.length > 0 ? await contactResolver(ctx.container).contacts(personIds, ctx) : []).map((contact) => [
      contact.personId,
      contact.name,
    ]),
  )
  return {
    items: rows.map((row) => ({
      id: row.id,
      personId: row.personId ?? null,
      name: row.personId ? (names.get(row.personId) ?? null) : null,
      channel: row.channel,
      reasons: row.reasons as AudienceReason[],
      status: row.status,
      skipReason: row.skipReason ?? null,
      failureCode: row.failureCode ?? null,
      attempts: row.attempts,
      lastAttemptAt: (row.sentAt ?? row.failedAt ?? (row.attempts > 0 ? row.updatedAt : null))?.toISOString() ?? null,
    })),
    total,
    page: pageNo,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  }
}

/** Reads one dispatch with its params decrypted, in the job's scope; null when absent there. */
export async function loadDispatch(
  em: EntityManager,
  scope: DispatchScope,
  dispatchId: string,
): Promise<Dispatch | null> {
  const rows = await findWithDecryption(em, Dispatch, { id: dispatchId, ...scope }, {}, scope)
  return rows.length > 0 ? rows[0] : null
}

/** Reads one delivery with its address and secret decrypted, in the job's scope; null when absent there. */
export async function loadDelivery(
  em: EntityManager,
  scope: DispatchScope,
  deliveryId: string,
): Promise<Delivery | null> {
  const rows = await findWithDecryption(em, Delivery, { id: deliveryId, ...scope }, {}, scope)
  return rows.length > 0 ? rows[0] : null
}

/** The `foundationDispatch` service a module resolves from DI (`dispatchService(container)`). */
export type DispatchService = {
  enqueue(em: EntityManager, request: DispatchRequest, ctx: Omit<AudienceContext, 'container'>): Promise<EnqueueResult>
  publish(dispatchId: string, scope: DispatchScope): Promise<void>
  deliveriesOf(
    dispatchId: string,
    page: { page?: number; pageSize?: number; problemsOnly?: boolean },
    ctx: Omit<AudienceContext, 'container'>,
  ): Promise<PagedDeliveries>
  /**
   * The idempotency keys among `keys` that already have a dispatch in the organization — the "already told" marker of
   * a notice sent once (DD-L09: the people life-cycle job keeps no marker table of its own).
   */
  existingKeys(keys: readonly string[], scope: DispatchScope): Promise<Set<string>>
  /**
   * When the dispatch of one idempotency key was written in the organization, or null when there is none — the "sent
   * at" of a message sent once per record (a coach's reminder of one session, #2101).
   */
  keySentAt(key: string, scope: DispatchScope): Promise<Date | null>
  /**
   * The delivery counts of several dispatches by status, keyed by dispatch id (a dispatch without rows is absent);
   * `options.channel` counts one channel only.
   */
  countsOf(
    dispatchIds: readonly string[],
    ctx: Omit<AudienceContext, 'container'>,
    options?: { channel?: RecipientChannel },
  ): Promise<Map<string, DeliveryCounts>>
}

/** How many deliveries of one dispatch (one per recipient and channel) are in each status (`DeliveryStatusList`). */
export type DeliveryCounts = { queued: number; sent: number; failed: number; skipped: number }

/** The delivery counts of several dispatches by status, for a staff view of many messages at once (DD-M09). */
export async function deliveryCounts(
  dispatchIds: readonly string[],
  ctx: AudienceContext,
  options: { channel?: RecipientChannel } = {},
): Promise<Map<string, DeliveryCounts>> {
  const em = ctx.em ?? ctx.container.resolve<EntityManager>('em').fork()
  const rows = await deliveryCountsOf(
    em,
    { tenantId: ctx.tenantId, organizationId: ctx.organizationId },
    [...new Set(dispatchIds)],
    options.channel,
  )
  return new Map(rows.map(({ dispatchId, ...counts }) => [dispatchId, counts]))
}

/** How many keys one `existingKeys` query carries. */
const KEY_LOOKUP_CHUNK = 500

/** The idempotency keys among `keys` that already have a dispatch in the organization. */
export async function existingDispatchKeys(
  em: EntityManager,
  keys: readonly string[],
  scope: DispatchScope,
): Promise<Set<string>> {
  const unique = [...new Set(keys)]
  const found = new Set<string>()
  for (let start = 0; start < unique.length; start += KEY_LOOKUP_CHUNK) {
    const rows = await em.find(
      Dispatch,
      {
        tenantId: scope.tenantId,
        organizationId: scope.organizationId,
        idempotencyKey: { $in: unique.slice(start, start + KEY_LOOKUP_CHUNK) },
      },
      { fields: ['id', 'idempotencyKey'] },
    )
    for (const row of rows) found.add(row.idempotencyKey)
  }
  return found
}

/** When the dispatch of `key` was written in the organization; null when the key has no dispatch there. */
export async function dispatchKeySentAt(em: EntityManager, key: string, scope: DispatchScope): Promise<Date | null> {
  const row = await em.findOne(
    Dispatch,
    { tenantId: scope.tenantId, organizationId: scope.organizationId, idempotencyKey: key },
    { fields: ['id', 'createdAt'] },
  )
  return row ? row.createdAt : null
}

export function createDispatchService(container: AwilixContainer): DispatchService {
  return {
    existingKeys: (keys, scope) => existingDispatchKeys(container.resolve<EntityManager>('em').fork(), keys, scope),
    keySentAt: (key, scope) => dispatchKeySentAt(container.resolve<EntityManager>('em').fork(), key, scope),
    enqueue: (em, request, ctx) => enqueueDispatch(em, request, { ...ctx, container }),
    publish: (dispatchId, scope) => publishDispatch(container, dispatchId, scope),
    deliveriesOf: (dispatchId, page, ctx) => deliveriesOf(dispatchId, page, { ...ctx, container }),
    countsOf: (dispatchIds, ctx, options) => deliveryCounts(dispatchIds, { ...ctx, container }, options),
  }
}

/**
 * Erasure of one person (engineering standards S9.6, people life-cycle spec *Security → Erasure*; #528): the
 * person's deliveries lose the person and account ids, the address with its hash and the secret parameters, in the
 * caller's transaction (`people.persons.anonymize`). The delivery stays as a count on its dispatch; a queued one has no
 * address left and ends `failed`. Returns how many deliveries changed.
 */
export async function eraseRecipientDeliveries(
  em: EntityManager,
  scope: DispatchScope,
  personId: string,
): Promise<number> {
  return em.nativeUpdate(
    Delivery,
    { tenantId: scope.tenantId, organizationId: scope.organizationId, personId },
    { personId: null, userId: null, email: null, emailHash: null, secretParams: null, updatedAt: new Date() },
  )
}

/**
 * Erasure of a bare address (sign-up form spec *API* → applicant CLI, Ask First approved on #788, 2026-11-26; #800):
 * the deliveries sent to an address without a person record (an applicant who never became a member) lose the address
 * with its hash and the secret parameters, found by the address's lookup hash (`email_hash`, every candidate hash
 * version) — the counterpart of `eraseRecipientDeliveries`, which finds by person id. In the caller's transaction; only
 * deliveries without a person are touched. Returns how many deliveries changed.
 */
export async function eraseAddressDeliveries(em: EntityManager, scope: DispatchScope, email: string): Promise<number> {
  const trimmed = email.trim()
  if (!trimmed) return 0
  const hashes = [...new Set([...deliveryEmail.lookup(trimmed), ...deliveryEmail.lookup(trimmed.toLowerCase())])]
  return em.nativeUpdate(
    Delivery,
    {
      tenantId: scope.tenantId,
      organizationId: scope.organizationId,
      personId: null,
      emailHash: { $in: hashes },
    },
    { userId: null, email: null, emailHash: null, secretParams: null, updatedAt: new Date() },
  )
}
