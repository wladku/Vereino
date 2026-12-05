import { OptionalProps } from '@mikro-orm/core'
import { Check, Entity, Index, PrimaryKey, Property, Unique } from '@mikro-orm/decorators/legacy'
import { ScopedEntityBase, decorateScopedEntityBase, type ScopedEntityOptionalProps } from '@vereino/db'
import type { SignupStatus, SlotAudience, SlotStatus } from '../lib/rules'

decorateScopedEntityBase({ PrimaryKey, Property })

/**
 * The club's duties switch and withdrawal cut-off (volunteer duty spec VD-D02, *Data Models* → `duties_settings`;
 * #1126): one row per club, no row = off. Edited by the club administrator on `/backend/duties/settings`.
 */
@Entity({ tableName: 'duties_settings' })
@Unique({ name: 'duties_settings_organization_unique', properties: ['organizationId'] })
@Check({
  name: 'duties_settings_cutoff_check',
  expression: 'withdraw_cutoff_hours between 0 and 168',
})
@Index({ name: 'duties_settings_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
export class DutySettings extends ScopedEntityBase {
  [OptionalProps]?: ScopedEntityOptionalProps | 'enabled' | 'withdrawCutoffHours'

  @Property({ name: 'enabled', type: 'boolean', default: false })
  enabled: boolean = false

  @Property({ name: 'withdraw_cutoff_hours', type: 'smallint', default: 24 })
  withdrawCutoffHours: number = 24
}

/**
 * A duty on one session (`duties_slots`): the session, its activity, group and section are `activities` / `groups` ids
 * (no relation, snapshots for grants, audiences and the series reconcile); `session_start_at` / `session_end_at` are the
 * session's times the slot was last aligned with, so a move shifts it by the start offset. A slot on a club event as a
 * whole (phase 5, REQ-VD16, #1130) names the event instead (`club_event_id`, audience `event`), with the event's
 * section (null for a whole-club event), no session, activity or group, and the event's span as its session times;
 * check `duties_slots_target_check`: exactly one of the session and the event, and the audience that fits it. `taken` counts the active
 * sign-ups and changes only under the slot's row lock, with a targeted update that leaves `updated_at` alone (the
 * version covers the staff-editable fields). The notes are encrypted (`encryption.ts`).
 */
@Entity({ tableName: 'duties_slots' })
@Check({ name: 'duties_slots_capacity_check', expression: 'capacity between 1 and 20' })
@Check({ name: 'duties_slots_taken_check', expression: 'taken >= 0 and taken <= capacity' })
@Check({
  name: 'duties_slots_target_check',
  expression:
    "(occurrence_id is not null and club_event_id is null and activity_id is not null and group_id is not null and section_id is not null and audience in ('group', 'section')) or (occurrence_id is null and club_event_id is not null and activity_id is null and group_id is null and audience = 'event')",
})
@Index({ name: 'duties_slots_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
@Index({ name: 'duties_slots_org_occurrence_idx', properties: ['organizationId', 'occurrenceId', 'status'] })
@Index({ name: 'duties_slots_org_activity_idx', properties: ['organizationId', 'activityId'] })
@Index({ name: 'duties_slots_org_club_event_idx', properties: ['organizationId', 'clubEventId'] })
@Index({ name: 'duties_slots_org_section_start_idx', properties: ['organizationId', 'sectionId', 'startsAt'] })
@Index({ name: 'duties_slots_org_start_idx', properties: ['organizationId', 'startsAt'] })
@Index({ name: 'duties_slots_org_end_idx', properties: ['organizationId', 'endsAt'] })
export class DutySlot extends ScopedEntityBase {
  [OptionalProps]?:
    | ScopedEntityOptionalProps
    | 'notes'
    | 'taken'
    | 'status'
    | 'movedAt'
    | 'templateId'
    | 'lastHelpRequestAt'
    | 'createdByPersonId'
    | 'occurrenceId'
    | 'clubEventId'
    | 'activityId'
    | 'groupId'
    | 'sectionId'

  /** The session; null for a slot on a club event as a whole. */
  @Property({ name: 'occurrence_id', type: 'uuid', nullable: true })
  occurrenceId?: string | null

  /** The club event of a slot on the event as a whole (phase 5); null for a slot on a session. */
  @Property({ name: 'club_event_id', type: 'uuid', nullable: true })
  clubEventId?: string | null

  @Property({ name: 'activity_id', type: 'uuid', nullable: true })
  activityId?: string | null

  @Property({ name: 'group_id', type: 'uuid', nullable: true })
  groupId?: string | null

  /** Null only for a slot on a whole-club event. */
  @Property({ name: 'section_id', type: 'uuid', nullable: true })
  sectionId?: string | null

  @Property({ name: 'audience', type: 'text' })
  audience!: SlotAudience

  @Property({ name: 'name', type: 'text' })
  name!: string

  /** Free text up to 300 characters, encrypted. */
  @Property({ name: 'notes', type: 'text', nullable: true })
  notes?: string | null

  @Property({ name: 'starts_at', type: Date })
  startsAt!: Date

  @Property({ name: 'ends_at', type: Date })
  endsAt!: Date

  @Property({ name: 'session_start_at', type: Date })
  sessionStartAt!: Date

  @Property({ name: 'session_end_at', type: Date })
  sessionEndAt!: Date

  @Property({ name: 'capacity', type: 'smallint' })
  capacity!: number

  @Property({ name: 'taken', type: 'smallint', default: 0 })
  taken: number = 0

  @Property({ name: 'status', type: 'text', default: 'open' })
  status: SlotStatus = 'open'

  @Property({ name: 'moved_at', type: Date, nullable: true })
  movedAt?: Date | null

  /** The template the slot was created from (phase 2, statistics only). */
  @Property({ name: 'template_id', type: 'uuid', nullable: true })
  templateId?: string | null

  /** The last "Poproś o pomoc" (phase 3, the 6-hour rule). */
  @Property({ name: 'last_help_request_at', type: Date, nullable: true })
  lastHelpRequestAt?: Date | null

  @Property({ name: 'created_by_person_id', type: 'uuid', nullable: true })
  createdByPersonId?: string | null
}

/**
 * One person on one slot (`duties_signups`). `active` mirrors the statuses that hold a place, so the partial unique
 * index allows one active sign-up per person and slot. The slot's section and window are snapshots for the fairness
 * view, the overlap rule and the purge, refreshed when the slot moves.
 */
@Entity({ tableName: 'duties_signups' })
@Index({ name: 'duties_signups_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
@Index({ name: 'duties_signups_org_slot_idx', properties: ['organizationId', 'slotId'] })
@Index({ name: 'duties_signups_org_person_active_idx', properties: ['organizationId', 'personId', 'active'] })
@Index({ name: 'duties_signups_org_section_end_idx', properties: ['organizationId', 'sectionId', 'slotEndsAt'] })
@Index({
  name: 'duties_signups_active_unique',
  expression:
    'create unique index "duties_signups_active_unique" on "duties_signups" ("organization_id", "slot_id", "person_id") where active = true and deleted_at is null',
})
@Index({
  name: 'duties_signups_org_expires_idx',
  expression:
    'create index "duties_signups_org_expires_idx" on "duties_signups" ("organization_id", "expires_at") where status = \'proposed\'',
})
export class DutySignup extends ScopedEntityBase {
  [OptionalProps]?:
    | ScopedEntityOptionalProps
    | 'status'
    | 'active'
    | 'assignedByPersonId'
    | 'expiresAt'
    | 'replacedBySignupId'
    | 'decidedAt'
    | 'decidedByPersonId'
    | 'sectionId'

  @Property({ name: 'slot_id', type: 'uuid' })
  slotId!: string

  @Property({ name: 'person_id', type: 'uuid' })
  personId!: string

  /** The slot's section; null on a slot of a whole-club event (phase 5). */
  @Property({ name: 'section_id', type: 'uuid', nullable: true })
  sectionId?: string | null

  @Property({ name: 'slot_starts_at', type: Date })
  slotStartsAt!: Date

  @Property({ name: 'slot_ends_at', type: Date })
  slotEndsAt!: Date

  @Property({ name: 'status', type: 'text', default: 'confirmed' })
  status: SignupStatus = 'confirmed'

  @Property({ name: 'active', type: 'boolean', default: true })
  active: boolean = true

  @Property({ name: 'assigned_by_person_id', type: 'uuid', nullable: true })
  assignedByPersonId?: string | null

  @Property({ name: 'expires_at', type: Date, nullable: true })
  expiresAt?: Date | null

  @Property({ name: 'replaced_by_signup_id', type: 'uuid', nullable: true })
  replacedBySignupId?: string | null

  @Property({ name: 'decided_at', type: Date, nullable: true })
  decidedAt?: Date | null

  @Property({ name: 'decided_by_person_id', type: 'uuid', nullable: true })
  decidedByPersonId?: string | null
}

/**
 * A section's duty template (`duties_templates`; volunteer duty spec *Data Models*, REQ-VD09, phase 2, #1127): a name
 * unique among the section's live templates and up to 12 items, applied to a session in one step as independent slots
 * (each slot remembers `template_id` for statistics only). `items` is the encrypted JSON text of the items (their notes
 * may name people; `encryption.ts`), validated by the commands on every write.
 */
@Entity({ tableName: 'duties_templates' })
@Index({ name: 'duties_templates_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
@Index({ name: 'duties_templates_org_section_idx', properties: ['organizationId', 'sectionId'] })
@Index({
  name: 'duties_templates_name_unique',
  expression:
    'create unique index "duties_templates_name_unique" on "duties_templates" ("organization_id", "section_id", "name_key") where deleted_at is null',
})
export class DutyTemplate extends ScopedEntityBase {
  [OptionalProps]?: ScopedEntityOptionalProps

  @Property({ name: 'section_id', type: 'uuid' })
  sectionId!: string

  @Property({ name: 'name', type: 'text' })
  name!: string

  /** The name folded for the uniqueness check (`templateNameKey`: case and spaces ignored). */
  @Property({ name: 'name_key', type: 'text' })
  nameKey!: string

  /** Encrypted JSON text of `TemplateItem[]` (1–12 items). */
  @Property({ name: 'items', type: 'text' })
  items!: string
}
