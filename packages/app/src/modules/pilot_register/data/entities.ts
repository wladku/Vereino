import { OptionalProps } from '@mikro-orm/core'
import { Check, Entity, Index, Property, PrimaryKey } from '@mikro-orm/decorators/legacy'
import { ScopedEntityBase, decorateScopedEntityBase, type ScopedEntityOptionalProps } from '@vereino/db'
import type { PilotStatus } from '../lib/status'

decorateScopedEntityBase({ PrimaryKey, Property })

/**
 * One club's pilot (pilot register spec *Data Models* → `pilot_register_pilots`, REQ-PR01; #993). The row lives in the
 * operator scope (`tenant_id`, `organization_id` from `VEREINO_OPERATOR_*`), never in the club's organization; the
 * club is named by scalar ids (no relation) and a snapshot of its own identifiers (name, slug, time zone, locale; no
 * person's data, Q-PR05). `end_date` is stored for the list filters and recomputed on every change of the start or
 * the length. The note is encrypted (`encryption.ts`). Never soft-deleted: a deleted club's row stays `ended` with
 * `club_deleted_at` (the operator's business record). The reminder and decision columns are filled by phases 2–3.
 */
@Entity({ tableName: 'pilot_register_pilots' })
@Check({ name: 'pilot_register_pilots_length_check', expression: 'length_months between 1 and 36' })
@Index({ name: 'pilot_register_pilots_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
@Index({ name: 'pilot_register_pilots_status_end_idx', properties: ['organizationId', 'status', 'endDate'] })
@Index({ name: 'pilot_register_pilots_counted_idx', properties: ['organizationId', 'counted'] })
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

  /** Free text up to 2000 characters, encrypted (it may name people). */
  @Property({ name: 'note', type: 'text', nullable: true })
  note?: string | null
}
