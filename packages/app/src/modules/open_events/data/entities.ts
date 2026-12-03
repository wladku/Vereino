import { OptionalProps } from '@mikro-orm/core'
import { Check, Entity, Index, PrimaryKey, Property } from '@mikro-orm/decorators/legacy'
import { ScopedEntityBase, decorateScopedEntityBase, type ScopedEntityOptionalProps } from '@vereino/db'
import type { CategoryKind, PartnerClub } from '../lib/setup'

decorateScopedEntityBase({ PrimaryKey, Property })

/**
 * The sign-up settings of one club event (open tournaments spec *Data Models* → `open_events_events`, DD-OE02; #1111):
 * a 1:1 extension of an `activities` club event by its scalar id (no relation), unique among live rows of the
 * organization. The contact shown to entrants is encrypted (`encryption.ts`). `event_starts_at` / `event_ends_at` are
 * cached from `activities.clubEventFacts` and refreshed by the club event subscribers; `cancelled_at` is set when the
 * club event is cancelled. `signup_enabled` defaults to false, so nothing is public until an organiser turns it on.
 */
@Entity({ tableName: 'open_events_events' })
@Check({ name: 'open_events_events_organizers_check', expression: 'cardinality(organizer_person_ids) <= 5' })
@Index({ name: 'open_events_events_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
@Index({
  name: 'open_events_events_club_event_unique',
  expression:
    'create unique index "open_events_events_club_event_unique" on "open_events_events" ("organization_id", "club_event_id") where deleted_at is null',
})
export class OpenEvent extends ScopedEntityBase {
  [OptionalProps]?:
    | ScopedEntityOptionalProps
    | 'signupEnabled'
    | 'signupClosesAt'
    | 'contactName'
    | 'contactEmail'
    | 'contactPhone'
    | 'rulesUrl'
    | 'informationText'
    | 'organizerPersonIds'
    | 'partnerClubs'
    | 'eventStartsAt'
    | 'eventEndsAt'
    | 'cancelledAt'

  @Property({ name: 'club_event_id', type: 'uuid' })
  clubEventId!: string

  @Property({ name: 'signup_enabled', type: 'boolean', default: false })
  signupEnabled: boolean = false

  /** BR-OE6: the sign-up deadline; at most the event start; required while sign-up is on. */
  @Property({ name: 'signup_closes_at', type: Date, nullable: true })
  signupClosesAt?: Date | null

  @Property({ name: 'contact_name', type: 'text', nullable: true })
  contactName?: string | null

  @Property({ name: 'contact_email', type: 'text', nullable: true })
  contactEmail?: string | null

  @Property({ name: 'contact_phone', type: 'text', nullable: true })
  contactPhone?: string | null

  @Property({ name: 'rules_url', type: 'text', nullable: true })
  rulesUrl?: string | null

  /** ≤ 6000 characters; null = the built-in default text (Q-OE11). */
  @Property({ name: 'information_text', type: 'text', nullable: true })
  informationText?: string | null

  /** DD-OE12: up to five persons holding the coach or coordinator role, named organisers of this event. */
  @Property({ name: 'organizer_person_ids', type: 'text[]', columnType: 'uuid[]', defaultRaw: `'{}'` })
  organizerPersonIds: string[] = []

  /** DD-OE10: `[{ id, name, institutionId? }]`, at most 30; names typed or picked from the club's institutions. */
  @Property({ name: 'partner_clubs', type: 'json', defaultRaw: `'[]'::jsonb` })
  partnerClubs: PartnerClub[] = []

  @Property({ name: 'event_starts_at', type: Date, nullable: true })
  eventStartsAt?: Date | null

  @Property({ name: 'event_ends_at', type: Date, nullable: true })
  eventEndsAt?: Date | null

  @Property({ name: 'cancelled_at', type: Date, nullable: true })
  cancelledAt?: Date | null
}

/**
 * A category of an open event (open tournaments spec *Data Models* → `open_events_categories`, DD-OE05; #1111): a kind
 * (team or individual), a birth-year range, places (null = no limit) and three fees in minor units of the club's
 * currency (`fee_member` for individual categories only). Fees and places stay editable (BR-OE7).
 */
@Entity({ tableName: 'open_events_categories' })
@Check({ name: 'open_events_categories_kind_check', expression: "kind in ('team', 'individual')" })
@Check({ name: 'open_events_categories_years_check', expression: 'birth_year_from <= birth_year_to' })
@Check({ name: 'open_events_categories_places_check', expression: 'places is null or places between 1 and 500' })
@Check({
  name: 'open_events_categories_fees_check',
  expression:
    'fee_standard >= 0 and (fee_member is null or fee_member >= 0) and (fee_partner is null or fee_partner >= 0)',
})
@Index({ name: 'open_events_categories_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
@Index({ name: 'open_events_categories_org_event_idx', properties: ['organizationId', 'openEventId', 'sortOrder'] })
export class OpenEventCategory extends ScopedEntityBase {
  [OptionalProps]?: ScopedEntityOptionalProps | 'places' | 'feeMember' | 'feePartner'

  @Property({ name: 'open_event_id', type: 'uuid' })
  openEventId!: string

  @Property({ name: 'name', type: 'text' })
  name!: string

  @Property({ name: 'kind', type: 'text' })
  kind!: CategoryKind

  @Property({ name: 'birth_year_from', type: 'integer' })
  birthYearFrom!: number

  @Property({ name: 'birth_year_to', type: 'integer' })
  birthYearTo!: number

  @Property({ name: 'places', type: 'integer', nullable: true })
  places?: number | null

  @Property({ name: 'fee_standard', type: 'integer' })
  feeStandard!: number

  @Property({ name: 'fee_member', type: 'integer', nullable: true })
  feeMember?: number | null

  @Property({ name: 'fee_partner', type: 'integer', nullable: true })
  feePartner?: number | null

  @Property({ name: 'currency', type: 'text' })
  currency!: string

  @Property({ name: 'sort_order', type: 'integer' })
  sortOrder!: number
}
