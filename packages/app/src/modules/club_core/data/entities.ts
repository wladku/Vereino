import { OptionalProps } from '@mikro-orm/core'
import { Check, Entity, Index, PrimaryKey, Property, Unique } from '@mikro-orm/decorators/legacy'
import type { OpeningHours } from '@vereino/core'
import {
  ScopedEntityBase,
  decorateScopedEntityBase,
  validFromColumn,
  validToColumn,
  type ScopedEntityOptionalProps,
} from '@vereino/db'

decorateScopedEntityBase({ PrimaryKey, Property })

/**
 * The club's settings, one row per organization (club spec DD-02, DD-37; foundation spec DD-F16). A club without a
 * row reads the defaults of `lib/settings.ts`; the first update creates the row. The public slug, publication, logo,
 * public description and contact phone are phase 1 steps 6–7 (#29), the rules and privacy-policy URLs of the page
 * footer #195: `public_slug` is globally unique, because the sessionless public pages resolve the club from it (DD-23,
 * DD-35) — its unique index backs that one lookup.
 */
@Entity({ tableName: 'club_core_club_settings' })
@Check({
  name: 'club_core_club_settings_retention_months_check',
  expression: 'former_participant_retention_months between 1 and 120',
})
@Check({
  name: 'club_core_club_settings_answer_days_check',
  expression: 'application_answer_days between 1 and 60',
})
@Check({
  name: 'club_core_club_settings_invitation_reminder_days_check',
  expression: 'invitation_reminder_days between 0 and 30',
})
@Unique({ name: 'club_core_club_settings_organization_unique', properties: ['organizationId'] })
@Index({ name: 'club_core_club_settings_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
@Index({
  name: 'club_core_club_settings_public_slug_unique',
  expression:
    'create unique index "club_core_club_settings_public_slug_unique" on "club_core_club_settings" ("public_slug") where public_slug is not null',
})
export class ClubSettings extends ScopedEntityBase {
  [OptionalProps]?:
    | ScopedEntityOptionalProps
    | 'ownAccountMinAge'
    | 'defaultLocale'
    | 'timezone'
    | 'shortName'
    | 'currency'
    | 'declarationKinds'
    | 'onlineFeeMode'
    | 'onlineFeePercent'
    | 'onlineFeeFixed'
    | 'coachSettlementModel'
    | 'showCalledUpChildren'
    | 'coachMayCancel'
    | 'coverConfirmation'
    | 'liftsEnabled'
    | 'pzpnCertificationLevel'
    | 'orderSalesDocument'
    | 'publicSlug'
    | 'contactPhone'
    | 'bankAccount'
    | 'logoAttachmentId'
    | 'publicDescription'
    | 'rulesUrl'
    | 'privacyPolicyUrl'
    | 'accentColor'
    | 'publication'
    | 'consentTexts'
    | 'offboardingNoticeAt'
    | 'offboardingDeleteAfter'
    | 'formerParticipantRetentionMonths'
    | 'outlineLibraryMaxVisibility'
    | 'trainingPlanAuthor'
    | 'applicationAgeReferenceDay'
    | 'applicationAnswerDays'
    | 'invitationReminderDays'
    | 'applicationInformation'
    | 'clubVocabulary'
    | 'organiserLegalForm'

  @Property({ name: 'own_account_min_age', type: 'int', default: 16 })
  ownAccountMinAge: number = 16

  @Property({ name: 'default_locale', type: 'text', default: 'pl' })
  defaultLocale: string = 'pl'

  @Property({ name: 'timezone', type: 'text', default: 'Europe/Warsaw' })
  timezone: string = 'Europe/Warsaw'

  @Property({ name: 'short_name', type: 'text', nullable: true })
  shortName?: string | null

  /** ISO 4217. */
  @Property({ name: 'currency', type: 'text', default: 'PLN' })
  currency: string = 'PLN'

  /** Declaration kind per activity type (D-026); keys and values validated by `lib/settings.ts`. */
  @Property({
    name: 'declaration_kinds',
    type: 'json',
    defaultRaw: `'{"training":"absence_only","match":"confirm","sparring":"confirm","tournament":"confirm","camp":"confirm","other":"confirm"}'::jsonb`,
  })
  declarationKinds: Record<string, string> = {
    training: 'absence_only',
    match: 'confirm',
    sparring: 'confirm',
    tournament: 'confirm',
    camp: 'confirm',
    other: 'confirm',
  }

  /** `club_pays` | `payer_pays`. */
  @Property({ name: 'online_fee_mode', type: 'text', default: 'club_pays' })
  onlineFeeMode: string = 'club_pays'

  /** Percentage with two decimals; the driver returns the decimal as a string. */
  @Property({ name: 'online_fee_percent', type: 'decimal', precision: 5, scale: 2, default: 0 })
  onlineFeePercent: string = '0'

  /** Minor units (grosz). */
  @Property({ name: 'online_fee_fixed', type: 'int', default: 0 })
  onlineFeeFixed: number = 0

  /** `units_per_contract` | `fixed_base_adjusted`; stored only (no settlement logic before A05). */
  @Property({ name: 'coach_settlement_model', type: 'text', default: 'units_per_contract' })
  coachSettlementModel: string = 'units_per_contract'

  /** `none` | `consented`. */
  @Property({ name: 'show_called_up_children', type: 'text', default: 'none' })
  showCalledUpChildren: string = 'none'

  /** Whether a coach may cancel a session (#199); `false` leaves only reporting an absence. */
  @Property({ name: 'coach_may_cancel', type: 'boolean', default: true })
  coachMayCancel: boolean = true

  /** `coordinator` | `automatic`: who confirms a cover request a colleague accepted (#1581, DD-CS04). */
  @Property({ name: 'cover_confirmation', type: 'text', default: 'coordinator' })
  coverConfirmation: string = 'coordinator'

  /** Whether parent lifts are on for the whole club (parent lifts spec REQ-LF01, #922); off by default. */
  @Property({ name: 'lifts_enabled', type: 'boolean', default: false })
  liftsEnabled: boolean = false

  /** The PZPN certification level (SZSP copy view spec REQ-SZ01, #1020): green, bronze, silver, gold; null = none. */
  @Property({ name: 'pzpn_certification_level', type: 'text', nullable: true })
  pzpnCertificationLevel?: string | null

  /** `none` | `receipt` | `invoice`; only `none` is accepted in 1.0. */
  @Property({ name: 'order_sales_document', type: 'text', default: 'none' })
  orderSalesDocument: string = 'none'

  /**
   * Months without membership, role, guardianship or open charge after which the daily `people:retention-sweep`
   * anonymises a former participant (club spec REQ-041, amendment B; 1–120, default 12; #471).
   */
  @Property({ name: 'former_participant_retention_months', type: 'int', default: 12 })
  formerParticipantRetentionMonths: number = 12

  /**
   * The widest level the club's coaches may publish training outlines at (training outlines spec B-O1, BR-O4, D-038
   * §4; #685): `club` (never published), `clubs` (clubs on Vereino, the default) or `public`.
   */
  @Property({ name: 'outline_library_max_visibility', type: 'text', default: 'clubs' })
  outlineLibraryMaxVisibility: string = 'clubs'

  /**
   * Who writes the season plan of a team group (season plan and inspection pack spec Q3, AF-2; #2027): `coach` (the
   * default) or `coordinator`; one of `TRAINING_PLAN_AUTHORS` of `lib/settings.ts`.
   */
  @Property({ name: 'training_plan_author', type: 'text', default: 'coach' })
  trainingPlanAuthor: string = 'coach'

  /** The age reference day of section applications, `MM-DD` (sign-up form spec DD-J03, REQ-J02). */
  @Property({ name: 'application_age_reference_day', type: 'text', default: '09-01' })
  applicationAgeReferenceDay: string = '09-01'

  /** Days a coordinator has to answer an application before it counts as overdue (REQ-J02; 1–60). */
  @Property({ name: 'application_answer_days', type: 'smallint', default: 7 })
  applicationAnswerDays: number = 7

  /**
   * Days after the invitation before the one reminder to a family that has not joined (family invitations spec
   * REQ-FI05, Q-FI04; #1848): 0–30, default 5, 0 = no reminder.
   */
  @Property({ name: 'invitation_reminder_days', type: 'smallint', default: 5 })
  invitationReminderDays: number = 5

  /** The club's "Information for applicants" (≤ 6000; null = the built-in text; not a consent text, B-J2). */
  @Property({ name: 'application_information', type: 'text', nullable: true })
  applicationInformation?: string | null

  /**
   * The club-wide words for people (section vocabulary spec REQ-SV11, DD-SV09; #1740): one of `VOCABULARY_IDS` of
   * `@vereino/core`, checked by the settings command; null = the derived rule of REQ-SV03 (the vocabulary all live
   * sections share, else `classes`).
   */
  @Property({ name: 'club_vocabulary', type: 'text', nullable: true })
  clubVocabulary?: string | null

  /**
   * The legal form of the club's organiser (#1896): one of `ORGANISER_LEGAL_FORMS` of `lib/settings.ts`, checked by the
   * settings library; null = not given. Stored and shown only.
   */
  @Property({ name: 'organiser_legal_form', type: 'text', nullable: true })
  organiserLegalForm?: string | null

  /** Globally unique slug of the public pages `/p/{publicSlug}` (DD-23); null until the club chooses one. */
  @Property({ name: 'public_slug', type: 'text', nullable: true })
  publicSlug?: string | null

  /** The club's phone shown with the `contact` block. */
  @Property({ name: 'contact_phone', type: 'text', nullable: true })
  contactPhone?: string | null

  /**
   * The club's own bank account (an NRB stored as its 26 digits, #111): the transfer instructions on the payer's
   * `/club/payments` show it with the payer code. Not encrypted: every payer of the club is shown it.
   */
  @Property({ name: 'bank_account', type: 'text', nullable: true })
  bankAccount?: string | null

  /** The club logo in `attachments` (glossary *Logo*); null shows the initial of the club name. */
  @Property({ name: 'logo_attachment_id', type: 'uuid', nullable: true })
  logoAttachmentId?: string | null

  /** The club description on its public page. */
  @Property({ name: 'public_description', type: 'text', nullable: true })
  publicDescription?: string | null

  /** The URL of the club's rules, linked in the public page footer when set (#195). */
  @Property({ name: 'rules_url', type: 'text', nullable: true })
  rulesUrl?: string | null

  /** The URL of the club's privacy policy, linked in the public page footer when set (#195). */
  @Property({ name: 'privacy_policy_url', type: 'text', nullable: true })
  privacyPolicyUrl?: string | null

  /**
   * The club's own colour (design tokens R06.2, #486): `#rrggbb` in lower case, painting the member header bar, the
   * public hero and the fallback logo; null uses the default, `--primary`. Read through `clubAccent` of `@vereino/core`.
   */
  @Property({ name: 'accent_color', type: 'text', nullable: true })
  accentColor?: string | null

  /**
   * The club's consent texts (DD-39; people life-cycle spec REQ-L10, DD-L11; #309): `{ <key>: { text, changedAt } }`
   * for the keys of `lib/consent-texts.ts`; a missing key uses the built-in text. Read through `parseConsentTexts`.
   */
  @Property({ name: 'consent_texts', type: 'json', defaultRaw: `'{}'::jsonb` })
  consentTexts: Record<string, unknown> = {}

  /**
   * When the club gave notice to leave the instance (many clubs spec phase 4, REQ-M06, J-M03; #632): set by the
   * operator command `club_core offboard-club`; null while the club stays.
   */
  @Property({ name: 'offboarding_notice_at', type: Date, nullable: true })
  offboardingNoticeAt?: Date | null

  /**
   * The first moment `club_core delete-club` may delete the club: the notice plus the notice period (30 days, Q-M06).
   * After the deletion the row stays as the slug's tombstone (`deleted_at` set, BR-M4) until the slug is released.
   */
  @Property({ name: 'offboarding_delete_after', type: Date, nullable: true })
  offboardingDeleteAfter?: Date | null

  /** `{ enabled, blocks }` (glossary *Publication*); everything off by default, read through `lib/publication.ts`. */
  @Property({
    name: 'publication',
    type: 'json',
    defaultRaw: `'{"enabled":false,"blocks":{"description_schedule":false,"conditions":false,"prices":false,"coaches":false,"materials":false,"contact":false,"places_calendar":false,"online_requests":false}}'::jsonb`,
  })
  publication: Record<string, unknown> = {
    enabled: false,
    blocks: {
      description_schedule: false,
      conditions: false,
      prices: false,
      coaches: false,
      materials: false,
      contact: false,
      places_calendar: false,
      online_requests: false,
    },
  }
}

/**
 * A section of the club (club spec glossary *Section*): the unit of the coordinator's scope. Coordinators are
 * `people` role assignments (`coordinator` + `section_id`), never stored here. The logo and the public fields are
 * phase 1 steps 6–7 (#29): the contact fields are business contact details written for publication, never read from
 * the people records; the slug is unique among the club's live sections. The name is unique case-insensitively among
 * the club's live sections and the short description feeds the public tile (UX parity spec DD-U05, REQ-U02); the
 * name index is built concurrently by its own migration.
 */
@Entity({ tableName: 'club_core_sections' })
@Index({ name: 'club_core_sections_org_active_idx', properties: ['organizationId', 'isActive'] })
@Index({ name: 'club_core_sections_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
@Index({
  name: 'club_core_sections_org_public_slug_unique',
  expression:
    'create unique index "club_core_sections_org_public_slug_unique" on "club_core_sections" ("organization_id", "public_slug") where deleted_at is null and public_slug is not null',
})
@Index({
  name: 'club_core_sections_org_name_unique',
  expression:
    'create unique index "club_core_sections_org_name_unique" on "club_core_sections" ("organization_id", lower("name")) where deleted_at is null',
})
export class Section extends ScopedEntityBase {
  [OptionalProps]?:
    | ScopedEntityOptionalProps
    | 'description'
    | 'isActive'
    | 'logoAttachmentId'
    | 'isPublic'
    | 'publicSlug'
    | 'publicDescription'
    | 'publicConditions'
    | 'publicContactName'
    | 'publicContactEmail'
    | 'publicContactPhone'
    | 'shortDescription'
    | 'acceptsApplications'
    | 'pzpnSchool'
    | 'discipline'
    | 'vocabulary'

  @Property({ name: 'name', type: 'text' })
  name!: string

  /** Internal description (not published). */
  @Property({ name: 'description', type: 'text', nullable: true })
  description?: string | null

  @Property({ name: 'is_active', type: 'boolean', default: true })
  isActive: boolean = true

  /** The section's own logo in `attachments`; null shows the club logo (glossary *Logo*). */
  @Property({ name: 'logo_attachment_id', type: 'uuid', nullable: true })
  logoAttachmentId?: string | null

  /** Shown on the public pages (DD-29); requires `public_slug`. */
  @Property({ name: 'is_public', type: 'boolean', default: false })
  isPublic: boolean = false

  /** Slug of `/p/{club}/sections/{publicSlug}`, unique among the club's live sections. */
  @Property({ name: 'public_slug', type: 'text', nullable: true })
  publicSlug?: string | null

  /** Plain text of the public description (the description half of the `description_schedule` block). */
  @Property({ name: 'public_description', type: 'text', nullable: true })
  publicDescription?: string | null

  /** Terms of the section (age, attire, declaration) — the `conditions` block. */
  @Property({ name: 'public_conditions', type: 'text', nullable: true })
  publicConditions?: string | null

  @Property({ name: 'public_contact_name', type: 'text', nullable: true })
  publicContactName?: string | null

  @Property({ name: 'public_contact_email', type: 'text', nullable: true })
  publicContactEmail?: string | null

  @Property({ name: 'public_contact_phone', type: 'text', nullable: true })
  publicContactPhone?: string | null

  /** Plain text of at most 160 characters shown on the section's tile of the public club page (P-01). */
  @Property({ name: 'short_description', type: 'varchar', length: 160, nullable: true })
  shortDescription?: string | null

  /**
   * Whether the section takes online applications through its sign-up form (sign-up form spec REQ-J01, D-041); off
   * until the club turns it on, so nothing is public before (Rollout).
   */
  @Property({ name: 'accepts_applications', type: 'boolean', default: false })
  acceptsApplications: boolean = false

  /**
   * Part of the club's PZPN-certified school (SZSP copy view spec REQ-SZ01, DD-SZ02; #1020): the teams of such a section
   * are school teams while the club has a certification level. Written only by the club settings command.
   */
  @Property({ name: 'pzpn_school', type: 'boolean', default: false })
  pzpnSchool: boolean = false

  /**
   * The section's discipline (any-discipline spec REQ-AD01, DD-AD01, DD-AD04; #1501): one of `DISCIPLINE_IDS` of
   * `@vereino/core`, checked by the section commands; every existing section is football. Its template seeds the
   * club's age categories of the discipline once (`groups.disciplineSeeder`).
   */
  @Property({ name: 'discipline', type: 'text', default: 'football' })
  discipline: string = 'football'

  /**
   * The section's words for people (section vocabulary spec REQ-SV11, DD-SV09; #1740): one of `VOCABULARY_IDS` of
   * `@vereino/core`, checked by the section commands; null = the default of the section's discipline.
   */
  @Property({ name: 'vocabulary', type: 'text', nullable: true })
  vocabulary?: string | null
}

/**
 * A file of a section's materials (club spec glossary *Section*: "public materials = attachments attached to the
 * section with a public flag"; #29). The bytes live in `attachments` (`attachment_id`, private partition); this row is
 * the module-owned link the platform's `persistLink` writes in the upload transaction, with the public flag and a
 * snapshot of the file's name, type and size, so lists never read the attachment rows.
 */
@Entity({ tableName: 'club_core_section_materials' })
@Index({ name: 'club_core_section_materials_org_section_idx', properties: ['organizationId', 'sectionId'] })
@Index({ name: 'club_core_section_materials_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
@Unique({ name: 'club_core_section_materials_attachment_unique', properties: ['attachmentId'] })
export class SectionMaterial extends ScopedEntityBase {
  [OptionalProps]?: ScopedEntityOptionalProps | 'isPublic'

  @Property({ name: 'section_id', type: 'uuid' })
  sectionId!: string

  @Property({ name: 'attachment_id', type: 'uuid' })
  attachmentId!: string

  @Property({ name: 'title', type: 'text' })
  title!: string

  @Property({ name: 'file_name', type: 'text' })
  fileName!: string

  @Property({ name: 'mime_type', type: 'text' })
  mimeType!: string

  @Property({ name: 'file_size', type: 'int' })
  fileSize!: number

  /** Downloadable from the public section page while the `materials` block is on. */
  @Property({ name: 'is_public', type: 'boolean', default: false })
  isPublic: boolean = false
}

/**
 * A node of the place hierarchy (club spec glossary *Place*): a complex groups pitches, halls, locker rooms and
 * pools; sessions and bookings point to a leaf. `contacts` is the encrypted JSON text of `{ role, name, phone }[]`
 * (`encryption.ts`). `opening_hours` holds the place's own opening hours (facilities spec DD-41, #121); a place
 * without them takes its nearest ancestor's. The regulations text and the files (`PlaceFile`: one regulations PDF,
 * photos) are the UX parity spec's phase 3 (REQ-U03, #86). The public slug, `is_public_schedule` and
 * `accepts_online_requests` are the public facility calendar's (club spec DD-23, DD-29; facilities spec phase 5 step
 * 5, #124): the slug is unique among the club's live places.
 */
@Entity({ tableName: 'club_core_places' })
@Index({ name: 'club_core_places_org_parent_idx', properties: ['organizationId', 'parentPlaceId'] })
@Index({ name: 'club_core_places_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
@Index({
  name: 'club_core_places_org_public_slug_unique',
  expression:
    'create unique index "club_core_places_org_public_slug_unique" on "club_core_places" ("organization_id", "public_slug") where deleted_at is null and public_slug is not null',
})
export class Place extends ScopedEntityBase {
  [OptionalProps]?:
    | ScopedEntityOptionalProps
    | 'parentPlaceId'
    | 'surface'
    | 'address'
    | 'geoLat'
    | 'geoLng'
    | 'description'
    | 'ownerInstitutionId'
    | 'managedByClub'
    | 'isExternal'
    | 'rentedByClub'
    | 'capacityGroups'
    | 'contacts'
    | 'openingHours'
    | 'isActive'
    | 'regulationsText'
    | 'publicSlug'
    | 'isPublicSchedule'
    | 'acceptsOnlineRequests'

  /** Scalar id of the parent place in the same organization; null for a root. */
  @Property({ name: 'parent_place_id', type: 'uuid', nullable: true })
  parentPlaceId?: string | null

  /** `complex` | `pitch` | `multi_pitch` | `hall` | `locker_room` | `pool` | `other`. */
  @Property({ name: 'kind', type: 'text' })
  kind!: string

  @Property({ name: 'name', type: 'text' })
  name!: string

  @Property({ name: 'surface', type: 'text', nullable: true })
  surface?: string | null

  @Property({ name: 'address', type: 'text', nullable: true })
  address?: string | null

  @Property({ name: 'geo_lat', type: 'decimal', precision: 9, scale: 6, nullable: true })
  geoLat?: string | null

  @Property({ name: 'geo_lng', type: 'decimal', precision: 9, scale: 6, nullable: true })
  geoLng?: string | null

  @Property({ name: 'description', type: 'text', nullable: true })
  description?: string | null

  /** Scalar id of the owning institution (`club_core_institutions`). */
  @Property({ name: 'owner_institution_id', type: 'uuid', nullable: true })
  ownerInstitutionId?: string | null

  @Property({ name: 'managed_by_club', type: 'boolean', default: false })
  managedByClub: boolean = false

  @Property({ name: 'is_external', type: 'boolean', default: false })
  isExternal: boolean = false

  /** The club rents the place from its owner and checks the owner's bill (REQ-038). */
  @Property({ name: 'rented_by_club', type: 'boolean', default: false })
  rentedByClub: boolean = false

  /** How many club groups can use the place at the same time (≥ 1). */
  @Property({ name: 'capacity_groups', type: 'int', default: 1 })
  capacityGroups: number = 1

  /** Encrypted JSON text of the contacts. */
  @Property({ name: 'contacts', type: 'text', nullable: true })
  contacts?: string | null

  /** `{ seasons: [{ from, to, windows: [{ weekday, from, to }] }] }` (DD-41); null = inherited from the parent. */
  @Property({ name: 'opening_hours', type: 'json', nullable: true })
  openingHours?: OpeningHours | null

  @Property({ name: 'is_active', type: 'boolean', default: true })
  isActive: boolean = true

  /** The place's rules as plain text (at most 20 000 characters); public rules, no personal data. */
  @Property({ name: 'regulations_text', type: 'text', nullable: true })
  regulationsText?: string | null

  /** Slug of `/p/{club}/places/{publicSlug}` (DD-23), unique among the club's live places; null until chosen. */
  @Property({ name: 'public_slug', type: 'text', nullable: true })
  publicSlug?: string | null

  /** The place's calendar is public (DD-29, with the club's `places_calendar` block); requires `public_slug`. */
  @Property({ name: 'is_public_schedule', type: 'boolean', default: false })
  isPublicSchedule: boolean = false

  /** Guests may request a booking from the public calendar (REQ-024, with the club's `online_requests` block). */
  @Property({ name: 'accepts_online_requests', type: 'boolean', default: false })
  acceptsOnlineRequests: boolean = false
}

/**
 * A file of a place (UX parity spec, REQ-U03, DD-U06; #86): a photo (PNG, JPEG or WebP) or the one regulations PDF.
 * The bytes live in `attachments` (private partition, owner `club_core:place`, assignment `club_core:place_file`);
 * this row is the module-owned link the platform's `persistLink` writes in the upload transaction, with a snapshot of
 * the file's name, type and size, so lists never read the attachment rows. A place has at most one live regulations
 * file (partial unique index); photos keep their upload order in `position`.
 */
@Entity({ tableName: 'club_core_place_files' })
@Index({ name: 'club_core_place_files_org_place_kind_idx', properties: ['organizationId', 'placeId', 'kind'] })
@Index({ name: 'club_core_place_files_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
@Unique({ name: 'club_core_place_files_attachment_unique', properties: ['attachmentId'] })
@Index({
  name: 'club_core_place_files_regulations_unique',
  expression:
    'create unique index "club_core_place_files_regulations_unique" on "club_core_place_files" ("organization_id", "place_id") where kind = \'regulations\' and deleted_at is null',
})
export class PlaceFile extends ScopedEntityBase {
  [OptionalProps]?: ScopedEntityOptionalProps | 'position'

  @Property({ name: 'place_id', type: 'uuid' })
  placeId!: string

  @Property({ name: 'attachment_id', type: 'uuid' })
  attachmentId!: string

  /** `photo` | `regulations`. */
  @Property({ name: 'kind', type: 'varchar', length: 16 })
  kind!: string

  /** Photo order, 0-based; 0 for the regulations file. */
  @Property({ name: 'position', type: 'int', default: 0 })
  position: number = 0

  @Property({ name: 'file_name', type: 'text' })
  fileName!: string

  @Property({ name: 'mime_type', type: 'text' })
  mimeType!: string

  @Property({ name: 'file_size', type: 'int' })
  fileSize!: number
}

/**
 * An institution the club works with (club spec *Data Models* → `club_core_institutions`): the municipality that
 * owns a complex, a school, a sponsor. Contact, bank account and notes are encrypted (`encryption.ts`).
 */
@Entity({ tableName: 'club_core_institutions' })
@Index({ name: 'club_core_institutions_org_type_idx', properties: ['organizationId', 'type'] })
@Index({ name: 'club_core_institutions_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
export class Institution extends ScopedEntityBase {
  [OptionalProps]?:
    ScopedEntityOptionalProps | 'address' | 'contactName' | 'contactPhone' | 'contactEmail' | 'bankAccount' | 'notes'

  @Property({ name: 'name', type: 'text' })
  name!: string

  /** `municipality` | `school` | `club` | `company` | `sponsor` | `other`. */
  @Property({ name: 'type', type: 'text' })
  type!: string

  @Property({ name: 'address', type: 'text', nullable: true })
  address?: string | null

  @Property({ name: 'contact_name', type: 'text', nullable: true })
  contactName?: string | null

  @Property({ name: 'contact_phone', type: 'text', nullable: true })
  contactPhone?: string | null

  @Property({ name: 'contact_email', type: 'text', nullable: true })
  contactEmail?: string | null

  @Property({ name: 'bank_account', type: 'text', nullable: true })
  bankAccount?: string | null

  @Property({ name: 'notes', type: 'text', nullable: true })
  notes?: string | null
}

/**
 * A contract of the club (club spec *Data Models* → `club_core_contracts`, DD-09; #96): a coach contract with the
 * rates of the club's settlement model (phase 2), later the management agreement (phase 5). `terms` is the encrypted
 * JSON text of the rates (`encryption.ts`); active contracts of one kind for one party never overlap (409
 * `contract_overlap`). The party is a person (`people`) or an institution, held as a scalar id. `notes` is the
 * encrypted free text of the club administrator (#1879).
 */
@Entity({ tableName: 'club_core_contracts' })
@Index({ name: 'club_core_contracts_party_idx', properties: ['organizationId', 'partyType', 'partyId', 'kind'] })
@Index({ name: 'club_core_contracts_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
export class Contract extends ScopedEntityBase {
  [OptionalProps]?: ScopedEntityOptionalProps | 'validTo' | 'terms' | 'notes' | 'attachmentId'

  /** `person` | `institution`. */
  @Property({ name: 'party_type', type: 'text' })
  partyType!: string

  @Property({ name: 'party_id', type: 'uuid' })
  partyId!: string

  /** `coach` | `facility_management` | `rental` | `grant` | `other`. */
  @Property({ name: 'kind', type: 'text' })
  kind!: string

  @Property(validFromColumn())
  validFrom!: string

  @Property(validToColumn())
  validTo?: string | null

  /** Encrypted JSON text of the terms; a coach contract holds its rates in grosz (`lib/contracts.ts`). */
  @Property({ name: 'terms', type: 'text', nullable: true })
  terms?: string | null

  /** Encrypted free-text notes of the club administrator, up to 4000 characters (P19 Q9; #1879), like an institution's. */
  @Property({ name: 'notes', type: 'text', nullable: true })
  notes?: string | null

  /**
   * The signed contract as one PDF in the private `attachments` partition (people life-cycle spec *Data Models*,
   * REQ-L12; #312): up to 10 MB; a second upload replaces the first; read through
   * `GET /api/club_core/contracts/{id}/attachment` with `club_core.contracts.manage`.
   */
  @Property({ name: 'attachment_id', type: 'uuid', nullable: true })
  attachmentId?: string | null
}

/**
 * The ledger of `club_core seed-pilot` (pilot club seed spec PL-D06, Q-PL02 approved on #968, 2026-11-30): one row per
 * seeded record, keyed by its natural key (`group:1`, `child:1:3`, …), so a re-run skips what it seeded and every seeded
 * row of a pilot club is findable without a marker column on each module's tables. Two keys are bookkeeping: `anchor`
 * (`value` = the first run's date, every date of the plan is relative to it) and `lease` (`value` = the expiry of the
 * running seed, deleted when the run ends). No personal data: keys hold indexes and dates, never names. Insert-only,
 * except the lease row.
 */
@Entity({ tableName: 'club_core_pilot_seed_items' })
@Unique({ name: 'club_core_pilot_seed_items_org_key_unique', properties: ['organizationId', 'itemKey'] })
@Index({ name: 'club_core_pilot_seed_items_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
export class PilotSeedItem extends ScopedEntityBase {
  [OptionalProps]?: ScopedEntityOptionalProps | 'recordId' | 'value'

  @Property({ name: 'item_key', type: 'text' })
  itemKey!: string

  /** The contributor's module id, e.g. `people`. */
  @Property({ name: 'module', type: 'text' })
  module!: string

  /** The seeded entity's class name, e.g. `Person`; `PilotSeedItem` for `anchor` and `lease`. */
  @Property({ name: 'entity', type: 'text' })
  entity!: string

  @Property({ name: 'record_id', type: 'uuid', nullable: true })
  recordId?: string | null

  @Property({ name: 'value', type: 'text', nullable: true })
  value?: string | null
}

/**
 * The club access state (club access state spec *Data Models*, REQ-AS01, DD-AS02; Q-AS01 approved by the owner on
 * #1529, 2026-12-13): at most one live row per club, in the club's own scope, written only by the command
 * `club_core.access_state.set` from a writer's club job (today `pilot_register`). It holds what the club sees and is
 * restricted by — the access status, the term end, the first paid month, the price guarantee, the contact address and
 * the restriction stage with its dates (all computed by the writer, DD-AS03) — and the sent-at timestamps of the club
 * notices. No row: nothing is shown and nothing is restricted. No personal data. A separate table, not columns on
 * `ClubSettings`, so the daily write never bumps the settings form's version (DD-AS02).
 */
@Entity({ tableName: 'club_core_access_states' })
@Index({
  name: 'club_core_access_states_club_unique',
  expression:
    'create unique index "club_core_access_states_club_unique" on "club_core_access_states" ("tenant_id", "organization_id") where deleted_at is null',
})
@Index({ name: 'club_core_access_states_tenant_stage_idx', properties: ['tenantId', 'restrictionStage'] })
export class ClubAccessState extends ScopedEntityBase {
  [OptionalProps]?:
    | ScopedEntityOptionalProps
    | 'termEndsOn'
    | 'firstPaidMonth'
    | 'priceGuaranteedUntil'
    | 'contactEmail'
    | 'restrictionStage'
    | 'restrictionCause'
    | 'restrictionStartedOn'
    | 'readOnlyFrom'
    | 'deletionDate'
    | 'ending30SentAt'
    | 'ending7SentAt'
    | 'graceNoticeSentAt'
    | 'readOnlyNoticeSentAt'
    | 'deletion30SentAt'
    | 'deletion7SentAt'

  /** The writer's module id (`pilot_register`); for the audit only. */
  @Property({ name: 'source', type: 'text' })
  source!: string

  /** `awaiting_start`, `trial`, `deciding`, `paid`, `ended` or `no_decision` (`lib/access-state.ts`). */
  @Property({ name: 'status', type: 'text' })
  status!: string

  /** `YYYY-MM-DD` in the club's calendar. */
  @Property({ name: 'term_ends_on', type: 'date', nullable: true })
  termEndsOn?: string | null

  @Property({ name: 'first_paid_month', type: 'date', nullable: true })
  firstPaidMonth?: string | null

  @Property({ name: 'price_guaranteed_until', type: 'date', nullable: true })
  priceGuaranteedUntil?: string | null

  /** The writer's business contact (not personal data). */
  @Property({ name: 'contact_email', type: 'text', nullable: true })
  contactEmail?: string | null

  /** `grace`, `read_only` or `due_for_deletion`; set together with the three dates below, or all null. */
  @Property({ name: 'restriction_stage', type: 'text', nullable: true })
  restrictionStage?: string | null

  /**
   * `pilot_ended` or `payment_overdue` (`lib/access-state.ts`, #1953), set with the stage; null without a restriction.
   * A row stored before #1953 has null with a stage, which reads as `pilot_ended`.
   */
  @Property({ name: 'restriction_cause', type: 'text', nullable: true })
  restrictionCause?: string | null

  @Property({ name: 'restriction_started_on', type: 'date', nullable: true })
  restrictionStartedOn?: string | null

  @Property({ name: 'read_only_from', type: 'date', nullable: true })
  readOnlyFrom?: string | null

  @Property({ name: 'deletion_date', type: 'date', nullable: true })
  deletionDate?: string | null

  @Property({ name: 'ending_30_sent_at', type: Date, nullable: true })
  ending30SentAt?: Date | null

  @Property({ name: 'ending_7_sent_at', type: Date, nullable: true })
  ending7SentAt?: Date | null

  @Property({ name: 'grace_notice_sent_at', type: Date, nullable: true })
  graceNoticeSentAt?: Date | null

  @Property({ name: 'read_only_notice_sent_at', type: Date, nullable: true })
  readOnlyNoticeSentAt?: Date | null

  @Property({ name: 'deletion_30_sent_at', type: Date, nullable: true })
  deletion30SentAt?: Date | null

  @Property({ name: 'deletion_7_sent_at', type: Date, nullable: true })
  deletion7SentAt?: Date | null
}
