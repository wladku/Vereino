import { OptionalProps } from '@mikro-orm/core'
import { Entity, Index, PrimaryKey, Property, Unique } from '@mikro-orm/decorators/legacy'
import { ScopedEntityBase, decorateScopedEntityBase, type ScopedEntityOptionalProps } from '@vereino/db'
import type { PushCategory } from '../lib/categories'
import type { DeliveryStatus } from '../lib/delivery-rules'

decorateScopedEntityBase({ PrimaryKey, Property })

/**
 * One browser push subscription of one user on this club's origin (web push spec *Data Models* →
 * `web_push_subscriptions`; #1123). The endpoint is a capability URL: it and the two keys are encrypted
 * (`encryption.ts`), the endpoint is found by its lookup hash, and a removed subscription is deleted, never kept with
 * `deleted_at`. One row per endpoint in an organization: the same endpoint subscribed by another user moves to them.
 */
@Entity({ tableName: 'web_push_subscriptions' })
@Index({ name: 'web_push_subscriptions_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
@Index({ name: 'web_push_subscriptions_org_user_idx', properties: ['organizationId', 'userId'] })
@Index({ name: 'web_push_subscriptions_org_confirmed_idx', properties: ['organizationId', 'confirmedAt'] })
@Unique({ name: 'web_push_subscriptions_org_endpoint_unique', properties: ['organizationId', 'endpointHash'] })
export class PushSubscription extends ScopedEntityBase {
  [OptionalProps]?:
    | ScopedEntityOptionalProps
    | 'locale'
    | 'lastSuccessAt'
    | 'failureCount'
    | 'firstFailureAt'

  @Property({ name: 'user_id', type: 'uuid' })
  userId!: string

  /** Encrypted; https on an allow-listed push-service host (DD-WP06). */
  @Property({ name: 'endpoint', type: 'text' })
  endpoint!: string

  @Property({ name: 'endpoint_hash', type: 'text' })
  endpointHash!: string

  /** Encrypted base64url P-256 public key of the browser (65 bytes). */
  @Property({ name: 'p256dh', type: 'text' })
  p256dh!: string

  /** Encrypted base64url auth secret (16 bytes). */
  @Property({ name: 'auth', type: 'text' })
  auth!: string

  /** "Android · Chrome": derived at subscribe time, never the raw user agent. */
  @Property({ name: 'device_label', type: 'text' })
  deviceLabel!: string

  /** The device's language at subscribe time; the language of its pushes. */
  @Property({ name: 'locale', type: 'text', nullable: true })
  locale?: string | null

  /** Set on subscribe and on every app start that finds the same subscription. */
  @Property({ name: 'confirmed_at', type: Date })
  confirmedAt!: Date

  @Property({ name: 'last_success_at', type: Date, nullable: true })
  lastSuccessAt?: Date | null

  @Property({ name: 'failure_count', type: 'integer', default: 0 })
  failureCount: number = 0

  @Property({ name: 'first_failure_at', type: Date, nullable: true })
  firstFailureAt?: Date | null
}

/**
 * A user's push preferences in the club (`web_push_preferences`): the categories and the quiet hours apply to every
 * device of the user. `updated_at` is the optimistic lock of the preferences route.
 */
@Entity({ tableName: 'web_push_preferences' })
@Index({ name: 'web_push_preferences_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
@Unique({ name: 'web_push_preferences_org_user_unique', properties: ['organizationId', 'userId'] })
export class PushPreference extends ScopedEntityBase {
  [OptionalProps]?: ScopedEntityOptionalProps | 'quietEnabled' | 'quietStart' | 'quietEnd' | 'offerDismissedAt'

  @Property({ name: 'user_id', type: 'uuid' })
  userId!: string

  @Property({ name: 'categories', type: 'json' })
  categories!: Record<PushCategory, boolean>

  @Property({ name: 'quiet_enabled', type: 'boolean', default: true })
  quietEnabled: boolean = true

  /** `HH:MM` in the club's time zone. */
  @Property({ name: 'quiet_start', type: 'text', default: '21:00' })
  quietStart: string = '21:00'

  @Property({ name: 'quiet_end', type: 'text', default: '07:00' })
  quietEnd: string = '07:00'

  /** The server copy of "Not now" on the Today card (phase 2). */
  @Property({ name: 'offer_dismissed_at', type: Date, nullable: true })
  offerDismissedAt?: Date | null
}

/**
 * One push of one notification version to one subscription (`web_push_deliveries`, the outbox). The unique key makes
 * a replayed event add nothing, while a notification the platform refreshes under the same group key (a new
 * `created_at`) is pushed again. The payload is rendered when the row is written and encrypted. Settled rows are
 * deleted 30 days after they settle (Q-WP12).
 */
@Entity({ tableName: 'web_push_deliveries' })
@Index({ name: 'web_push_deliveries_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
@Index({ name: 'web_push_deliveries_org_status_due_idx', properties: ['organizationId', 'status', 'notBefore'] })
@Index({ name: 'web_push_deliveries_org_user_sent_idx', properties: ['organizationId', 'userId', 'sentAt'] })
@Unique({
  name: 'web_push_deliveries_notification_subscription_unique',
  properties: ['notificationId', 'notificationCreatedAt', 'subscriptionId'],
})
export class PushDelivery extends ScopedEntityBase {
  [OptionalProps]?:
    | ScopedEntityOptionalProps
    | 'notificationId'
    | 'notificationCreatedAt'
    | 'status'
    | 'nextAttemptAt'
    | 'leaseUntil'
    | 'attempts'
    | 'lastErrorCode'
    | 'sentAt'
    | 'clickedAt'
    | 'topic'
    | 'urgent'
    | 'deferred'
    | 'settledAt'

  /** The platform notification (scalar id); null for a test push. */
  @Property({ name: 'notification_id', type: 'uuid', nullable: true })
  notificationId?: string | null

  @Property({ name: 'notification_created_at', type: Date, nullable: true })
  notificationCreatedAt?: Date | null

  @Property({ name: 'subscription_id', type: 'uuid' })
  subscriptionId!: string

  @Property({ name: 'user_id', type: 'uuid' })
  userId!: string

  /** A category, or `test`. */
  @Property({ name: 'category', type: 'text' })
  category!: PushCategory | 'test'

  @Property({ name: 'urgent', type: 'boolean', default: false })
  urgent: boolean = false

  /** Encrypted JSON of the push payload (`lib/push-copy.ts`). */
  @Property({ name: 'payload', type: 'text' })
  payload!: string

  @Property({ name: 'topic', type: 'text', nullable: true })
  topic?: string | null

  @Property({ name: 'status', type: 'text', default: 'queued' })
  status: DeliveryStatus = 'queued'

  /** Not sent before this instant (the end of quiet hours for a non-urgent push). */
  @Property({ name: 'not_before', type: Date })
  notBefore!: Date

  /** Whether the row was written inside quiet hours (it is dropped if the notification is read meanwhile). */
  @Property({ name: 'deferred', type: 'boolean', default: false })
  deferred: boolean = false

  @Property({ name: 'expires_at', type: Date })
  expiresAt!: Date

  @Property({ name: 'next_attempt_at', type: Date, nullable: true })
  nextAttemptAt?: Date | null

  @Property({ name: 'lease_until', type: Date, nullable: true })
  leaseUntil?: Date | null

  @Property({ name: 'attempts', type: 'integer', default: 0 })
  attempts: number = 0

  @Property({ name: 'last_error_code', type: 'text', nullable: true })
  lastErrorCode?: string | null

  @Property({ name: 'sent_at', type: Date, nullable: true })
  sentAt?: Date | null

  @Property({ name: 'settled_at', type: Date, nullable: true })
  settledAt?: Date | null

  @Property({ name: 'clicked_at', type: Date, nullable: true })
  clickedAt?: Date | null
}
