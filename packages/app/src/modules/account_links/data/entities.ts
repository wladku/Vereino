import { OptionalProps } from '@mikro-orm/core'
import { Entity, Index, PrimaryKey, Property, Unique } from '@mikro-orm/decorators/legacy'
import {
  ScopedEntityBase,
  decorateScopedEntityBase,
  tokenLinkColumns,
  type ScopedEntityOptionalProps,
} from '@vereino/db'
import type { HandoffPurpose, LinkedVia, MergeRequestState } from '../lib/rules'

decorateScopedEntityBase({ PrimaryKey, Property })

/**
 * `account_links_memberships` (guardian account spec *Data Models*, DD-GA01, DD-GA02, BR-GA1…BR-GA4; #1139): one row
 * per club account that belongs to an account, stored in that club's tenant. The rows of one person share the random
 * `account_id`; there is no account table. A single-club person has no row (BR-GA4). Rows are hard-deleted, so the
 * table has no `deleted_at`. The user is the club's platform user (id only, no relation).
 */
@Entity({ tableName: 'account_links_memberships' })
@Unique({ name: 'account_links_memberships_user_uniq', properties: ['userId'] })
@Unique({ name: 'account_links_memberships_account_tenant_uniq', properties: ['accountId', 'tenantId'] })
@Index({ name: 'account_links_memberships_account_idx', properties: ['accountId'] })
@Index({ name: 'account_links_memberships_scope_idx', properties: ['tenantId', 'organizationId'] })
export class Membership {
  [OptionalProps]?: 'createdAt' | 'updatedAt' | 'passwordSyncedAt' | 'passwordFingerprint'

  @PrimaryKey({ type: 'uuid', defaultRaw: 'gen_random_uuid()' })
  id!: string

  @Property({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string

  @Property({ name: 'organization_id', type: 'uuid' })
  organizationId!: string

  /** The club's platform user (BR-GA1: in at most one account). */
  @Property({ name: 'user_id', type: 'uuid' })
  userId!: string

  /** The account: random, never derived from personal data, never sent to a client (BR-GA2: one row per club). */
  @Property({ name: 'account_id', type: 'uuid' })
  accountId!: string

  /** Informational: the club where the account began. */
  @Property({ name: 'is_origin', type: 'boolean' })
  isOrigin!: boolean

  @Property({ name: 'linked_via', type: 'text' })
  linkedVia!: LinkedVia

  /**
   * Phase 2 (BR-GA8; #1140): the time of the person's own password change this club's user carries — set first on the
   * row of the club where the person changed it, then on each club the copy reached.
   */
  @Property({ name: 'password_synced_at', type: Date, nullable: true })
  passwordSyncedAt?: Date | null

  /**
   * Phase 2 (DD-GA06; #1140): the SHA-256 of the password hash the person set in that own change (never the hash). A
   * copy, also a retry, is made only while the source user's hash still has this fingerprint: a staff reset or an
   * e-mail reset at the source afterwards is never carried into another club.
   */
  @Property({ name: 'password_fingerprint', type: 'text', nullable: true })
  passwordFingerprint?: string | null

  @Property({ name: 'created_at', type: Date, onCreate: () => new Date() })
  createdAt: Date = new Date()

  @Property({ name: 'updated_at', type: Date, onUpdate: () => new Date() })
  updatedAt: Date = new Date()
}

const handoffColumns = tokenLinkColumns({ use: 'single' })

/**
 * `account_links_handoffs` (guardian account spec *Data Models*, DD-GA04, DD-GA05, BR-GA6; foundation P-10; #1139): a
 * single-use code that carries a person from one club's address to another's. The row lives in the scope of the club
 * that owns its subject — the invited club for `link-request` and `link`, the target club for `switch` — and names the
 * club whose address alone may redeem it (`host_*`). Only the hash of the code is stored. Used and expired rows are
 * deleted after 24 hours by the daily `account_links:cleanup`.
 */
@Entity({ tableName: 'account_links_handoffs' })
@Index({ name: 'account_links_handoffs_scope_idx', properties: ['tenantId', 'organizationId'] })
export class Handoff extends ScopedEntityBase {
  [OptionalProps]?:
    | ScopedEntityOptionalProps
    | 'usedAt'
    | 'sourceUserId'
    | 'sourceTenantId'
    | 'sourceOrganizationId'
    | 'targetMembershipId'
    | 'invitationLinkId'
    | 'returnPath'

  @Property(handoffColumns.tokenHash)
  tokenHash!: string

  @Property(handoffColumns.expiresAt)
  expiresAt!: Date

  @Property(handoffColumns.usedAt)
  usedAt?: Date | null

  @Property({ name: 'purpose', type: 'text' })
  purpose!: HandoffPurpose

  /** The club whose address alone may redeem the code (BR-GA6). */
  @Property({ name: 'host_tenant_id', type: 'uuid' })
  hostTenantId!: string

  @Property({ name: 'host_organization_id', type: 'uuid' })
  hostOrganizationId!: string

  /** The signed-in user who issued it (`link`: the origin club's user; `switch`: the source club's user). */
  @Property({ name: 'source_user_id', type: 'uuid', nullable: true })
  sourceUserId?: string | null

  @Property({ name: 'source_tenant_id', type: 'uuid', nullable: true })
  sourceTenantId?: string | null

  @Property({ name: 'source_organization_id', type: 'uuid', nullable: true })
  sourceOrganizationId?: string | null

  /** `switch`: the membership of the target club the code signs in as. */
  @Property({ name: 'target_membership_id', type: 'uuid', nullable: true })
  targetMembershipId?: string | null

  /** `link-request` and `link`: the invited club's personal invitation link (`people_invitation_links`). */
  @Property({ name: 'invitation_link_id', type: 'uuid', nullable: true })
  invitationLinkId?: string | null

  /** `switch`: an allow-listed `/club/...` path to open after the redeem. */
  @Property({ name: 'return_path', type: 'text', nullable: true })
  returnPath?: string | null
}

/**
 * `account_links_merge_requests` (guardian account spec *Data Models*, J-GA05, DD-GA10; phase 4, #1142): the merge of
 * an existing account of another club ("joining") into the account of the club where the codes are entered
 * ("receiving"), stored in the receiving club's scope. It is reached only through the session of the receiving user
 * who redeemed the `merge` code, never by an id from a request. Both codes are stored as hashes; five wrong attempts
 * close it (`locked`), and it lives 15 minutes. Rows are deleted 24 hours after they end by `account_links:cleanup`.
 */
@Entity({ tableName: 'account_links_merge_requests' })
@Index({ name: 'account_links_merge_requests_scope_idx', properties: ['tenantId', 'organizationId'] })
@Index({ name: 'account_links_merge_requests_receiving_idx', properties: ['receivingUserId', 'state'] })
export class MergeRequest extends ScopedEntityBase {
  [OptionalProps]?: ScopedEntityOptionalProps | 'attempts' | 'endedAt'

  /** The receiving account, or a new one when the receiving user has no row yet (re-planned at the merge). */
  @Property({ name: 'account_id', type: 'uuid' })
  accountId!: string

  /** The signed-in user of this club who redeemed the `merge` code. */
  @Property({ name: 'receiving_user_id', type: 'uuid' })
  receivingUserId!: string

  /** The user of the other club who started the merge there. */
  @Property({ name: 'joining_user_id', type: 'uuid' })
  joiningUserId!: string

  @Property({ name: 'joining_tenant_id', type: 'uuid' })
  joiningTenantId!: string

  @Property({ name: 'joining_organization_id', type: 'uuid' })
  joiningOrganizationId!: string

  /** HMAC of the code e-mailed to the receiving user, keyed with the request id. */
  @Property({ name: 'code_receiving_hash', type: 'text' })
  codeReceivingHash!: string

  /** HMAC of the code e-mailed to the joining user, keyed with the request id. */
  @Property({ name: 'code_joining_hash', type: 'text' })
  codeJoiningHash!: string

  /** Wrong attempts so far; the fifth closes the request (`locked`). */
  @Property({ name: 'attempts', type: 'integer', default: 0 })
  attempts: number = 0

  @Property({ name: 'expires_at', type: Date })
  expiresAt!: Date

  @Property({ name: 'state', type: 'text' })
  state!: MergeRequestState

  /** When the request was merged, locked or replaced; null while it is open. */
  @Property({ name: 'ended_at', type: Date, nullable: true })
  endedAt?: Date | null
}
