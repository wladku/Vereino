import { OptionalProps } from '@mikro-orm/core'
import { Check, Entity, Index, Property, PrimaryKey } from '@mikro-orm/decorators/legacy'
import {
  AppendOnlyEntityBase,
  ScopedEntityBase,
  decorateAppendOnlyEntityBase,
  decorateScopedEntityBase,
  type AppendOnlyEntityOptionalProps,
  type ScopedEntityOptionalProps,
} from '@vereino/db'
import type { LapseStage } from '../lib/lapse'
import type { PilotStatus } from '../lib/status'

decorateScopedEntityBase({ PrimaryKey, Property })
decorateAppendOnlyEntityBase({ PrimaryKey, Property })

/**
 * One club's pilot (pilot register spec *Data Models* → `pilot_register_pilots`, REQ-PR01; #993). The row lives in the
 * operator scope (`tenant_id`, `organization_id` from `VEREINO_OPERATOR_*`), never in the club's organization; the
 * club is named by scalar ids (no relation) and a snapshot of its own identifiers (name, slug, time zone, locale; no
 * person's data, Q-PR05). `end_date` is stored for the list filters and recomputed on every change of the start or
 * the length. The note is encrypted (`encryption.ts`). Never soft-deleted: a deleted club's row stays `ended` with
 * `club_deleted_at` (the operator's business record). The reminder and decision columns are filled by phases 2–3; the
 * lapse columns by phase 4 (#1027), only while the operator switch `VEREINO_PILOT_LAPSE_RULE` is on.
 */
@Entity({ tableName: 'pilot_register_pilots' })
@Check({ name: 'pilot_register_pilots_length_check', expression: 'length_months between 1 and 36' })
@Index({ name: 'pilot_register_pilots_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
@Index({ name: 'pilot_register_pilots_status_end_idx', properties: ['organizationId', 'status', 'endDate'] })
@Index({ name: 'pilot_register_pilots_counted_idx', properties: ['organizationId', 'counted'] })
// The guards find the restricted club of a request by its tenant (one club = one tenant) among the lapsed rows.
@Index({ name: 'pilot_register_pilots_lapse_idx', properties: ['lapseStage', 'clubTenantId'] })
@Index({
  name: 'pilot_register_pilots_club_org_unique',
  expression:
    'create unique index "pilot_register_pilots_club_org_unique" on "pilot_register_pilots" ("club_organization_id")',
})
export class PilotRecord extends ScopedEntityBase {
  [OptionalProps]?:
    | ScopedEntityOptionalProps
    | 'counted'
    | 'status'
    | 'startDate'
    | 'lengthMonths'
    | 'endDate'
    | 'firstPaidMonth'
    | 'firstPaidMonthOverridden'
    | 'decidedAt'
    | 'agreedTierLabel'
    | 'clubDeletedAt'
    | 'reminder30SentAt'
    | 'reminder7SentAt'
    | 'lapseStage'
    | 'lapseStartedOn'
    | 'lapseGraceNoticeSentAt'
    | 'lapseReadOnlyNoticeSentAt'
    | 'lapseDeletion30SentAt'
    | 'lapseDeletion7SentAt'
    | 'stagingPilot'
    | 'stagingPilotSince'
    | 'note'

  @Property({ name: 'club_tenant_id', type: 'uuid' })
  clubTenantId!: string

  @Property({ name: 'club_organization_id', type: 'uuid' })
  clubOrganizationId!: string

  @Property({ name: 'club_name', type: 'text' })
  clubName!: string

  @Property({ name: 'club_slug', type: 'text', nullable: true })
  clubSlug?: string | null

  @Property({ name: 'club_time_zone', type: 'text' })
  clubTimeZone!: string

  @Property({ name: 'club_locale', type: 'text' })
  clubLocale!: string

  @Property({ name: 'counted', type: 'boolean', default: false })
  counted: boolean = false

  @Property({ name: 'status', type: 'text', default: 'awaiting_activation' })
  status: PilotStatus = 'awaiting_activation'

  /** `YYYY-MM-DD` in the club's time zone; null until activation. */
  @Property({ name: 'start_date', type: 'date', nullable: true })
  startDate?: string | null

  @Property({ name: 'length_months', type: 'smallint', default: 3 })
  lengthMonths: number = 3

  @Property({ name: 'end_date', type: 'date', nullable: true })
  endDate?: string | null

  /** The first day of a month; null until computed or set. */
  @Property({ name: 'first_paid_month', type: 'date', nullable: true })
  firstPaidMonth?: string | null

  @Property({ name: 'first_paid_month_overridden', type: 'boolean', default: false })
  firstPaidMonthOverridden: boolean = false

  @Property({ name: 'decided_at', type: Date, nullable: true })
  decidedAt?: Date | null

  @Property({ name: 'agreed_tier_label', type: 'text', nullable: true })
  agreedTierLabel?: string | null

  @Property({ name: 'club_deleted_at', type: Date, nullable: true })
  clubDeletedAt?: Date | null

  @Property({ name: 'reminder_30_sent_at', type: Date, nullable: true })
  reminder30SentAt?: Date | null

  @Property({ name: 'reminder_7_sent_at', type: Date, nullable: true })
  reminder7SentAt?: Date | null

  /** Phase 4 (#1027): `grace`, `read_only` or `due_for_deletion`; null without a lapse. Set by the daily job only. */
  @Property({ name: 'lapse_stage', type: 'text', nullable: true })
  lapseStage?: LapseStage | null

  /** The grace start (`YYYY-MM-DD`, club time zone), at least the day after the end; the stage dates follow from it. */
  @Property({ name: 'lapse_started_on', type: 'date', nullable: true })
  lapseStartedOn?: string | null

  @Property({ name: 'lapse_grace_notice_sent_at', type: Date, nullable: true })
  lapseGraceNoticeSentAt?: Date | null

  @Property({ name: 'lapse_read_only_notice_sent_at', type: Date, nullable: true })
  lapseReadOnlyNoticeSentAt?: Date | null

  @Property({ name: 'lapse_deletion_30_sent_at', type: Date, nullable: true })
  lapseDeletion30SentAt?: Date | null

  @Property({ name: 'lapse_deletion_7_sent_at', type: Date, nullable: true })
  lapseDeletion7SentAt?: Date | null

  /**
   * Operator usage statistics (#1396, DD-US11): a not counted row the operator marked as a staging pilot on a
   * non-production instance. It gets the full usage statistics; it never changes `counted`, dates, status moves,
   * reminders or the lapse rule (no earlier daily step reads it).
   */
  @Property({ name: 'staging_pilot', type: 'boolean', default: false })
  stagingPilot: boolean = false

  /** The marking day (`YYYY-MM-DD`, the club's time zone); cleared with the mark. */
  @Property({ name: 'staging_pilot_since', type: 'date', nullable: true })
  stagingPilotSince?: string | null

  /**
   * Operator usage statistics phase 2 (#1397, REQ-US07): the first club day of the current "gone quiet" spell of a
   * watched row (`YYYY-MM-DD`), set and cleared only by the usage step; null while the row is not quiet.
   */
  @Property({ name: 'quiet_since', type: 'date', nullable: true })
  quietSince?: string | null

  /** The last quiet e-mail of the spell: 0 = the start e-mail, n = reminder n; cleared with `quiet_since`. */
  @Property({ name: 'quiet_last_notice', type: 'integer', nullable: true })
  quietLastNotice?: number | null

  /** Free text up to 2000 characters, encrypted (it may name people). */
  @Property({ name: 'note', type: 'text', nullable: true })
  note?: string | null
}

/**
 * One club's count of active players for one calendar month (pilot register spec *Data Models* →
 * `pilot_register_snapshots`, REQ-PR06; #994). Operator scope; the pilot row is named by its id (same module, no
 * relation needed). Immutable and append-only: one per pilot and month (a second insert is a no-op); the tier label is
 * the one the thresholds gave when it was taken, so a later change of thresholds rewrites nothing.
 */
@Entity({ tableName: 'pilot_register_snapshots' })
@Check({ name: 'pilot_register_snapshots_players_check', expression: 'active_players >= 0' })
@Index({ name: 'pilot_register_snapshots_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
@Index({
  name: 'pilot_register_snapshots_pilot_month_unique',
  expression:
    'create unique index "pilot_register_snapshots_pilot_month_unique" on "pilot_register_snapshots" ("pilot_id", "month")',
})
export class PilotSnapshotRecord extends ScopedEntityBase {
  [OptionalProps]?: ScopedEntityOptionalProps | 'tierLabel'

  @Property({ name: 'pilot_id', type: 'uuid' })
  pilotId!: string

  /** The first day of the counted month (`YYYY-MM-DD`). */
  @Property({ name: 'month', type: 'date' })
  month!: string

  @Property({ name: 'active_players', type: 'integer' })
  activePlayers!: number

  @Property({ name: 'tier_label', type: 'text', nullable: true })
  tierLabel?: string | null

  @Property({ name: 'taken_at', type: Date })
  takenAt!: Date
}

/**
 * A size tier (pilot register spec *Data Models* → `pilot_register_tiers`, REQ-PR07; #994): a label and the smallest
 * count of active players it starts at; operator scope. No price. Label and threshold are each unique among the live
 * tiers of the scope; a deleted tier is soft-deleted (`deleted_at`).
 */
@Entity({ tableName: 'pilot_register_tiers' })
@Check({ name: 'pilot_register_tiers_min_check', expression: 'min_active_players >= 0' })
@Index({ name: 'pilot_register_tiers_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
@Index({
  name: 'pilot_register_tiers_label_unique',
  expression:
    'create unique index "pilot_register_tiers_label_unique" on "pilot_register_tiers" ("tenant_id", "organization_id", lower("label")) where deleted_at is null',
})
@Index({
  name: 'pilot_register_tiers_min_unique',
  expression:
    'create unique index "pilot_register_tiers_min_unique" on "pilot_register_tiers" ("tenant_id", "organization_id", "min_active_players") where deleted_at is null',
})
export class PilotTierRecord extends ScopedEntityBase {
  [OptionalProps]?: ScopedEntityOptionalProps

  @Property({ name: 'label', type: 'text' })
  label!: string

  @Property({ name: 'min_active_players', type: 'integer' })
  minActivePlayers!: number
}

/**
 * One usage count of one club day (operator usage statistics spec *Data Models* → `pilot_register_usage_days`,
 * DD-US03, REQ-US01, REQ-US02; #1396): the register row (`pilot_id`, scalar id), the club day, a catalogue key and a
 * non-negative integer. Operator scope only; append-only (a second insert of the same pilot, day and metric is a
 * no-op); never pruned and kept after the club's deletion with its register row (DD-US13). No column for a person, a
 * name, a free text or an amount.
 */
@Entity({ tableName: 'pilot_register_usage_days' })
@Check({ name: 'pilot_register_usage_days_value_check', expression: 'value >= 0' })
@Index({ name: 'pilot_register_usage_days_org_pilot_day_idx', properties: ['organizationId', 'pilotId', 'day'] })
@Index({ name: 'pilot_register_usage_days_org_day_idx', properties: ['organizationId', 'day'] })
@Index({
  name: 'pilot_register_usage_days_pilot_day_metric_unique',
  expression:
    'create unique index "pilot_register_usage_days_pilot_day_metric_unique" on "pilot_register_usage_days" ("pilot_id", "day", "metric")',
})
export class PilotUsageDayRecord extends AppendOnlyEntityBase {
  [OptionalProps]?: AppendOnlyEntityOptionalProps

  @Property({ name: 'pilot_id', type: 'uuid' })
  pilotId!: string

  /** The club day (`YYYY-MM-DD`, the club's time zone). */
  @Property({ name: 'day', type: 'date' })
  day!: string

  /** A key of the metric catalogue (`@vereino/core` `USAGE_METRIC_KEYS`). */
  @Property({ name: 'metric', type: 'varchar', length: 64 })
  metric!: string

  @Property({ name: 'value', type: 'integer' })
  value!: number
}
