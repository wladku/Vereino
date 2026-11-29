import { OptionalProps } from '@mikro-orm/core'
import { Check, Entity, Index, PrimaryKey, Property, Unique } from '@mikro-orm/decorators/legacy'
import { ScopedEntityBase, decorateScopedEntityBase, type ScopedEntityOptionalProps } from '@vereino/db'
import type { Audience, Direction, DriverKind, OfferStatus, RequestStatus } from '../lib/rules'

decorateScopedEntityBase({ PrimaryKey, Property })

/**
 * Seats for one session and direction (parent lifts spec *Data Models* → `lifts_offers`, LF-D04; #922). The session,
 * group and section are `activities` / `groups` ids (no relation); `session_end_at` is a snapshot for the purge.
 * `seats_taken` counts the children of agreed requests and changes only in a transaction that holds the row lock, with
 * a targeted update that leaves `updated_at` alone (the version covers the driver-editable fields only). The check and
 * the partial unique index are the database backstop. The pickup place and the note are encrypted (`encryption.ts`).
 */
@Entity({ tableName: 'lifts_offers' })
@Check({ name: 'lifts_offers_seats_check', expression: 'seats between 1 and 8' })
@Check({ name: 'lifts_offers_seats_taken_check', expression: 'seats_taken >= 0 and seats_taken <= seats' })
@Index({ name: 'lifts_offers_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
@Index({
  name: 'lifts_offers_org_occurrence_idx',
  properties: ['organizationId', 'occurrenceId', 'direction', 'status'],
})
@Index({ name: 'lifts_offers_org_session_end_idx', properties: ['organizationId', 'sessionEndAt'] })
@Index({ name: 'lifts_offers_org_driver_idx', properties: ['organizationId', 'driverPersonId'] })
@Index({
  name: 'lifts_offers_open_driver_unique',
  expression:
    'create unique index "lifts_offers_open_driver_unique" on "lifts_offers" ("organization_id", "occurrence_id", "direction", "driver_person_id") where status = \'open\' and deleted_at is null',
})
export class LiftOffer extends ScopedEntityBase {
  [OptionalProps]?: ScopedEntityOptionalProps | 'seatsTaken' | 'note' | 'status' | 'pairId'

  @Property({ name: 'occurrence_id', type: 'uuid' })
  occurrenceId!: string

  @Property({ name: 'group_id', type: 'uuid' })
  groupId!: string

  @Property({ name: 'section_id', type: 'uuid' })
  sectionId!: string

  @Property({ name: 'session_end_at', type: Date })
  sessionEndAt!: Date

  @Property({ name: 'direction', type: 'text' })
  direction!: Direction

  @Property({ name: 'driver_person_id', type: 'uuid' })
  driverPersonId!: string

  @Property({ name: 'driver_kind', type: 'text' })
  driverKind!: DriverKind

  @Property({ name: 'seats', type: 'smallint' })
  seats!: number

  @Property({ name: 'seats_taken', type: 'smallint', default: 0 })
  seatsTaken: number = 0

  /** Free text up to 80 characters, encrypted. */
  @Property({ name: 'pickup_place', type: 'text' })
  pickupPlace!: string

  /** `HH:MM` on the session date, club zone. */
  @Property({ name: 'pickup_time', type: 'text' })
  pickupTime!: string

  /** Free text up to 200 characters, encrypted. */
  @Property({ name: 'note', type: 'text', nullable: true })
  note?: string | null

  @Property({ name: 'status', type: 'text', default: 'open' })
  status: OfferStatus = 'open'

  /** Links the two offers of "both" (display only). */
  @Property({ name: 'pair_id', type: 'uuid', nullable: true })
  pairId?: string | null
}

/**
 * One request for seats (`lifts_requests`): one requester (a guardian, or an adult participant for themselves), one
 * session and direction, an optional target offer; agreed = a lift (`offer_id` set). See the vocabulary for the
 * statuses and audiences. The pickup place and the message are encrypted.
 */
@Entity({ tableName: 'lifts_requests' })
@Index({ name: 'lifts_requests_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
@Index({
  name: 'lifts_requests_org_occurrence_idx',
  properties: ['organizationId', 'occurrenceId', 'direction', 'status'],
})
@Index({ name: 'lifts_requests_org_requester_idx', properties: ['organizationId', 'requesterPersonId'] })
@Index({ name: 'lifts_requests_org_offer_idx', properties: ['organizationId', 'offerId'] })
@Index({ name: 'lifts_requests_org_session_end_idx', properties: ['organizationId', 'sessionEndAt'] })
export class LiftRequest extends ScopedEntityBase {
  [OptionalProps]?:
    | ScopedEntityOptionalProps
    | 'targetOfferId'
    | 'proposedOfferId'
    | 'offerId'
    | 'message'
    | 'status'
    | 'audience'
    | 'needsConfirmation'
    | 'driverConfirmedAt'
    | 'guardianConfirmedAt'
    | 'decidedAt'
    | 'decidedByPersonId'

  @Property({ name: 'occurrence_id', type: 'uuid' })
  occurrenceId!: string

  @Property({ name: 'group_id', type: 'uuid' })
  groupId!: string

  @Property({ name: 'section_id', type: 'uuid' })
  sectionId!: string

  @Property({ name: 'session_end_at', type: Date })
  sessionEndAt!: Date

  @Property({ name: 'direction', type: 'text' })
  direction!: Direction

  @Property({ name: 'requester_person_id', type: 'uuid' })
  requesterPersonId!: string

  @Property({ name: 'target_offer_id', type: 'uuid', nullable: true })
  targetOfferId?: string | null

  @Property({ name: 'proposed_offer_id', type: 'uuid', nullable: true })
  proposedOfferId?: string | null

  @Property({ name: 'offer_id', type: 'uuid', nullable: true })
  offerId?: string | null

  @Property({ name: 'pickup_place', type: 'text' })
  pickupPlace!: string

  @Property({ name: 'message', type: 'text', nullable: true })
  message?: string | null

  @Property({ name: 'status', type: 'text', default: 'open' })
  status: RequestStatus = 'open'

  @Property({ name: 'audience', type: 'text', default: 'circle' })
  audience: Audience = 'circle'

  @Property({ name: 'needs_confirmation', type: 'boolean', default: false })
  needsConfirmation: boolean = false

  @Property({ name: 'driver_confirmed_at', type: Date, nullable: true })
  driverConfirmedAt?: Date | null

  @Property({ name: 'guardian_confirmed_at', type: Date, nullable: true })
  guardianConfirmedAt?: Date | null

  @Property({ name: 'decided_at', type: Date, nullable: true })
  decidedAt?: Date | null

  @Property({ name: 'decided_by_person_id', type: 'uuid', nullable: true })
  decidedByPersonId?: string | null
}

/**
 * One passenger of a request (`lifts_request_children`): a ward of the requester on the roster, or the adult requester.
 * `active` mirrors the request's `open` / `proposed` / `agreed`, so the partial unique index allows one active request
 * or lift per child, session and direction.
 */
@Entity({ tableName: 'lifts_request_children' })
@Index({ name: 'lifts_request_children_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
@Index({ name: 'lifts_request_children_request_idx', properties: ['requestId'] })
@Index({
  name: 'lifts_request_children_active_unique',
  expression:
    'create unique index "lifts_request_children_active_unique" on "lifts_request_children" ("organization_id", "occurrence_id", "direction", "passenger_person_id") where active = true and deleted_at is null',
})
export class LiftPassenger extends ScopedEntityBase {
  [OptionalProps]?: ScopedEntityOptionalProps | 'active'

  @Property({ name: 'request_id', type: 'uuid' })
  requestId!: string

  @Property({ name: 'passenger_person_id', type: 'uuid' })
  passengerPersonId!: string

  @Property({ name: 'occurrence_id', type: 'uuid' })
  occurrenceId!: string

  @Property({ name: 'direction', type: 'text' })
  direction!: Direction

  @Property({ name: 'active', type: 'boolean', default: true })
  active: boolean = true
}

/** A person's acknowledgement of one version of the private-arrangement notice (`lifts_notice_acknowledgements`). */
@Entity({ tableName: 'lifts_notice_acknowledgements' })
@Unique({
  name: 'lifts_notice_acknowledgements_person_version_unique',
  properties: ['organizationId', 'personId', 'noticeVersion'],
})
@Index({ name: 'lifts_notice_acknowledgements_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
export class LiftNoticeAck extends ScopedEntityBase {
  [OptionalProps]?: ScopedEntityOptionalProps

  @Property({ name: 'person_id', type: 'uuid' })
  personId!: string

  @Property({ name: 'notice_version', type: 'text' })
  noticeVersion!: string

  @Property({ name: 'acknowledged_at', type: Date })
  acknowledgedAt!: Date
}
