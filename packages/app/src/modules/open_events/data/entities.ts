import { OptionalProps } from '@mikro-orm/core'
import { Check, Entity, Index, PrimaryKey, Property } from '@mikro-orm/decorators/legacy'
import {
  ScopedEntityBase,
  decorateScopedEntityBase,
  tokenLinkColumns,
  type ScopedEntityOptionalProps,
} from '@vereino/db'
import type { FeeState, FeeTier } from '../lib/fees'
import type { CategoryKind, PartnerClub } from '../lib/setup'
import type { EntryKind, EntrySource, EntryState } from '../lib/states'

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

/**
 * One team or one individual player in one category of an open event (open tournaments spec *Data Models* →
 * `open_events_entries`, DD-OE06, DD-OE08, BR-OE3; #1112). The entrant (the team's contact person or the child's
 * guardian), the child's names and club, the note and the reject reason are encrypted with the club's tenant key
 * (`encryption.ts`); `team_name` and `club_name` stay plain because they are published (REQ-OE14). No person id, ever.
 * `entrant_key` (BR-OE3) and `email_key` (the operator's data subject lookup, the resend routes) are keyed lookup
 * hashes. The waiting number is computed from `waiting_since`, never stored. Deleted 30 days after the event ends (R28)
 * or, unconfirmed, after 24 hours (R27). Fee columns come with phase 3, check-in with phase 4.
 */
@Entity({ tableName: 'open_events_entries' })
@Check({ name: 'open_events_entries_kind_check', expression: "kind in ('team', 'individual')" })
@Check({
  name: 'open_events_entries_state_check',
  expression: "state in ('unconfirmed', 'new', 'waiting', 'accepted', 'rejected', 'withdrawn', 'cancelled')",
})
@Check({ name: 'open_events_entries_source_check', expression: "source in ('form', 'organiser')" })
@Check({
  name: 'open_events_entries_players_check',
  expression: 'players_count is null or players_count between 1 and 60',
})
@Check({ name: 'open_events_entries_fee_state_check', expression: "fee_state in ('none', 'due', 'paid', 'cancelled')" })
@Check({
  name: 'open_events_entries_fee_tier_check',
  expression: "fee_tier is null or fee_tier in ('standard', 'member', 'partner')",
})
@Check({ name: 'open_events_entries_fee_amount_check', expression: 'fee_amount is null or fee_amount >= 0' })
@Check({
  name: 'open_events_entries_checked_in_players_check',
  expression: 'checked_in_players is null or checked_in_players between 1 and 60',
})
@Index({ name: 'open_events_entries_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
@Index({
  name: 'open_events_entries_org_event_category_state_idx',
  properties: ['organizationId', 'openEventId', 'categoryId', 'state'],
})
@Index({
  name: 'open_events_entries_org_category_state_waiting_idx',
  properties: ['organizationId', 'categoryId', 'state', 'waitingSince'],
})
@Index({
  name: 'open_events_entries_org_category_entrant_live_unique',
  expression:
    'create unique index "open_events_entries_org_category_entrant_live_unique" on "open_events_entries" ("organization_id", "category_id", "entrant_key") where state in (\'unconfirmed\', \'new\', \'waiting\', \'accepted\')',
})
@Index({
  name: 'open_events_entries_org_email_key_idx',
  properties: ['organizationId', 'emailKey'],
})
export class OpenEventEntry extends ScopedEntityBase {
  [OptionalProps]?:
    | ScopedEntityOptionalProps
    | 'teamName'
    | 'clubName'
    | 'playersCount'
    | 'birthYear'
    | 'partnerClubId'
    | 'waitingSince'
    | 'locale'
    | 'informationTextChangedAt'
    | 'confirmedAt'
    | 'decidedAt'
    | 'decidedByUserId'
    | 'closedAt'
    | 'childFirstName'
    | 'childLastName'
    | 'childClubName'
    | 'note'
    | 'decisionReason'
    | 'feeTier'
    | 'feeAmount'
    | 'feeState'
    | 'feePaidAt'
    | 'chargeId'
    | 'checkedInAt'
    | 'checkedInPlayers'
    | 'checkedInByUserId'

  @Property({ name: 'open_event_id', type: 'uuid' })
  openEventId!: string

  @Property({ name: 'category_id', type: 'uuid' })
  categoryId!: string

  @Property({ name: 'kind', type: 'text' })
  kind!: EntryKind

  @Property({ name: 'state', type: 'text' })
  state!: EntryState

  /** `form` (the public form) or `organiser` (added by hand, REQ-OE09). */
  @Property({ name: 'source', type: 'text' })
  source!: EntrySource

  /** Team entries: published (BR-OE9), so plain. */
  @Property({ name: 'team_name', type: 'text', nullable: true })
  teamName?: string | null

  @Property({ name: 'club_name', type: 'text', nullable: true })
  clubName?: string | null

  @Property({ name: 'players_count', type: 'integer', nullable: true })
  playersCount?: number | null

  /** Individual entries: the child's birth year (DD-OE05), never a birth date. */
  @Property({ name: 'birth_year', type: 'integer', nullable: true })
  birthYear?: number | null

  @Property({ name: 'entrant_key', type: 'text' })
  entrantKey!: string

  @Property({ name: 'email_key', type: 'text' })
  emailKey!: string

  /** The tier the entrant claims (DD-OE10); the organiser confirms it on accept (phase 3). */
  @Property({ name: 'fee_tier_claim', type: 'text' })
  feeTierClaim!: FeeTier

  /** The partner club claimed (an id of the event's `partner_clubs`). */
  @Property({ name: 'partner_club_id', type: 'uuid', nullable: true })
  partnerClubId?: string | null

  /** When the entry entered its category's waiting list (DD-OE08); the number is computed from it. */
  @Property({ name: 'waiting_since', type: Date, nullable: true })
  waitingSince?: Date | null

  /** The entrant's language for the e-mails. */
  @Property({ name: 'locale', type: 'text', nullable: true })
  locale?: string | null

  @Property({ name: 'rules_accepted_at', type: Date })
  rulesAcceptedAt!: Date

  @Property({ name: 'privacy_acknowledged_at', type: Date })
  privacyAcknowledgedAt!: Date

  /** The version of the information text the entrant was shown (the open event's last change). */
  @Property({ name: 'information_text_changed_at', type: Date, nullable: true })
  informationTextChangedAt?: Date | null

  @Property({ name: 'confirmed_at', type: Date, nullable: true })
  confirmedAt?: Date | null

  @Property({ name: 'decided_at', type: Date, nullable: true })
  decidedAt?: Date | null

  @Property({ name: 'decided_by_user_id', type: 'uuid', nullable: true })
  decidedByUserId?: string | null

  @Property({ name: 'closed_at', type: Date, nullable: true })
  closedAt?: Date | null

  /** The team's contact person or the child's guardian (encrypted). */
  @Property({ name: 'contact_first_name', type: 'text' })
  contactFirstName!: string

  @Property({ name: 'contact_last_name', type: 'text' })
  contactLastName!: string

  @Property({ name: 'contact_email', type: 'text' })
  contactEmail!: string

  @Property({ name: 'contact_phone', type: 'text' })
  contactPhone!: string

  @Property({ name: 'child_first_name', type: 'text', nullable: true })
  childFirstName?: string | null

  @Property({ name: 'child_last_name', type: 'text', nullable: true })
  childLastName?: string | null

  @Property({ name: 'child_club_name', type: 'text', nullable: true })
  childClubName?: string | null

  @Property({ name: 'note', type: 'text', nullable: true })
  note?: string | null

  /** The reject reason the entrant sees. */
  @Property({ name: 'decision_reason', type: 'text', nullable: true })
  decisionReason?: string | null

  /** The tier the organiser confirmed on accept (DD-OE10, phase 3, #1113); the charge uses it. */
  @Property({ name: 'fee_tier', type: 'text', nullable: true })
  feeTier?: FeeTier | null

  /** Minor units, fixed at acceptance from the category and the confirmed tier (BR-OE7). */
  @Property({ name: 'fee_amount', type: 'integer', nullable: true })
  feeAmount?: number | null

  /**
   * A cache of the fee's charge in `payments` (DD-OE09): `none` (no fee, or not accepted), `due`, `paid`, `cancelled`.
   * `payments` keeps the money; this column only sorts and filters the organiser's lists.
   */
  @Property({ name: 'fee_state', type: 'text', default: 'none' })
  feeState: FeeState = 'none'

  @Property({ name: 'fee_paid_at', type: Date, nullable: true })
  feePaidAt?: Date | null

  /** The `payments_charges` row of the fee (scalar id, no relation). */
  @Property({ name: 'charge_id', type: 'uuid', nullable: true })
  chargeId?: string | null

  /** M-OE4, REQ-OE13 (phase 4, #1114): when the organiser marked the entry arrived on the day; null = not arrived. */
  @Property({ name: 'checked_in_at', type: Date, nullable: true })
  checkedInAt?: Date | null

  /** The players a team brought (teams only; an individual entry is one player). */
  @Property({ name: 'checked_in_players', type: 'integer', nullable: true })
  checkedInPlayers?: number | null

  @Property({ name: 'checked_in_by_user_id', type: 'uuid', nullable: true })
  checkedInByUserId?: string | null
}

const confirmationLinkColumns = tokenLinkColumns({ use: 'single' })

/**
 * The e-mail confirmation link of an entry (DD-OE07, REQ-OE05; foundation P-10): single use, one hour. "Send again" and
 * a repeated submission delete the old link and issue a new one. `entry_id` is a scalar id.
 */
@Entity({ tableName: 'open_events_confirmation_links' })
@Index({ name: 'open_events_confirmation_links_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
@Index({ name: 'open_events_confirmation_links_org_entry_idx', properties: ['organizationId', 'entryId'] })
export class OpenEventConfirmationLink extends ScopedEntityBase {
  [OptionalProps]?: ScopedEntityOptionalProps | 'usedAt'

  @Property(confirmationLinkColumns.tokenHash)
  tokenHash!: string

  @Property(confirmationLinkColumns.expiresAt)
  expiresAt!: Date

  @Property(confirmationLinkColumns.usedAt)
  usedAt?: Date | null

  @Property({ name: 'entry_id', type: 'uuid' })
  entryId!: string
}

const entryLinkColumns = tokenLinkColumns({ use: 'until_expiry' })

/**
 * The entrant's status link (DD-OE07, REQ-OE06; foundation P-10): until expiry; deleted with its entry. Reissued (the old
 * one deleted) when the entrant asks for a new link.
 */
@Entity({ tableName: 'open_events_entry_links' })
@Index({ name: 'open_events_entry_links_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
@Index({ name: 'open_events_entry_links_org_entry_idx', properties: ['organizationId', 'entryId'] })
export class OpenEventEntryLink extends ScopedEntityBase {
  [OptionalProps]?: ScopedEntityOptionalProps | 'usedCount' | 'lastUsedAt'

  @Property(entryLinkColumns.tokenHash)
  tokenHash!: string

  @Property(entryLinkColumns.expiresAt)
  expiresAt!: Date

  @Property(entryLinkColumns.usedCount)
  usedCount: number = 0

  @Property(entryLinkColumns.lastUsedAt)
  lastUsedAt?: Date | null

  @Property({ name: 'entry_id', type: 'uuid' })
  entryId!: string
}

/**
 * The counts a category keeps after its entries are deleted (open tournaments spec DD-OE14, *Data Models* →
 * `open_events_category_stats`; #1112): written by the daily job just before it deletes the entries 30 days after the
 * event ends. Counts only, never a name. Phase 4 (#1114) adds `players_checked_in`.
 */
@Entity({ tableName: 'open_events_category_stats' })
@Index({ name: 'open_events_category_stats_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
@Index({
  name: 'open_events_category_stats_category_unique',
  expression:
    'create unique index "open_events_category_stats_category_unique" on "open_events_category_stats" ("organization_id", "category_id") where deleted_at is null',
})
export class OpenEventCategoryStats extends ScopedEntityBase {
  [OptionalProps]?: ScopedEntityOptionalProps | 'playersCheckedIn'

  @Property({ name: 'category_id', type: 'uuid' })
  categoryId!: string

  @Property({ name: 'entries_confirmed', type: 'integer' })
  entriesConfirmed!: number

  @Property({ name: 'entries_accepted', type: 'integer' })
  entriesAccepted!: number

  @Property({ name: 'entries_rejected', type: 'integer' })
  entriesRejected!: number

  @Property({ name: 'entries_withdrawn', type: 'integer' })
  entriesWithdrawn!: number

  /** Phase 4 (#1114): the players of the checked-in entries (a team's count, one per individual entry). */
  @Property({ name: 'players_checked_in', type: 'integer', default: 0 })
  playersCheckedIn: number = 0

  @Property({ name: 'computed_at', type: Date })
  computedAt!: Date
}

/**
 * The final standings of a team category (open tournaments spec *Data Models* → `open_events_standings`, BR-OE10,
 * REQ-OE15, M-OE6; #1114): one row per placed accepted entry, places 1…n with ties allowed. `published_at` is set on
 * every row of the category while the standings are published (the public block shows them by team name only).
 * Individual categories have none (Q-OE09). Deleted with the entries 30 days after the event ends (R28, DD-OE14);
 * `entry_id` and `category_id` are scalar ids.
 */
@Entity({ tableName: 'open_events_standings' })
@Check({ name: 'open_events_standings_place_check', expression: 'place between 1 and 200' })
@Index({ name: 'open_events_standings_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
@Index({ name: 'open_events_standings_org_category_idx', properties: ['organizationId', 'categoryId'] })
@Index({
  name: 'open_events_standings_entry_unique',
  expression:
    'create unique index "open_events_standings_entry_unique" on "open_events_standings" ("organization_id", "entry_id") where deleted_at is null',
})
export class OpenEventStanding extends ScopedEntityBase {
  [OptionalProps]?: ScopedEntityOptionalProps | 'publishedAt'

  @Property({ name: 'category_id', type: 'uuid' })
  categoryId!: string

  @Property({ name: 'entry_id', type: 'uuid' })
  entryId!: string

  @Property({ name: 'place', type: 'integer' })
  place!: number

  @Property({ name: 'published_at', type: Date, nullable: true })
  publishedAt?: Date | null
}
