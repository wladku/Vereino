import { OptionalProps } from '@mikro-orm/core'
import { Check, Entity, Index, PrimaryKey, Property, Unique } from '@mikro-orm/decorators/legacy'
import {
  AppendOnlyEntityBase,
  ScopedEntityBase,
  decorateAppendOnlyEntityBase,
  decorateScopedEntityBase,
  type AppendOnlyEntityOptionalProps,
  type ScopedEntityOptionalProps,
  tokenLinkColumns,
} from '@vereino/db'
import type { AbsenceCategory, AbsenceNoticeKind, AbsenceNoticeStatus, AbsenceReportedAs } from '../lib/absence-notices'
import type { ActivityType, OccurrenceStatus } from '../lib/activities-rules'
import type { ClubEventFileKind } from '../lib/club-event-files'
import type { CoverRequestStatus } from '../lib/cover-requests'
import type { ClubEventStatus } from '../lib/club-events'
import type { SubstitutionKind } from '../lib/substitutions'
import type { SzspEventKind } from '../lib/szsp-dictionary'
import type { SzspAttendanceStatus } from '../lib/szsp-attendance'
import type {
  ActualAttendance,
  Declared,
  DeclarationSource,
  DeclarationStatus,
  MinorDeclarationMode,
  PolicyScope,
  TimeoutDefault,
} from '../lib/policy'

decorateScopedEntityBase({ PrimaryKey, Property })
decorateAppendOnlyEntityBase({ PrimaryKey, Property })

/**
 * An activity of one group (club spec glossary *Activity*, *Data Models* → `activities_activities`, D02, REQ-005): a
 * recurring series (`recurrence_rule`, the foundation II RRULE subset with an `EXDATE` line) or a one-off event (no
 * rule: one session on `starts_on`, REQ-027). `section_id` is the group's section, copied when the activity is written;
 * `group_id`, `default_place_id`, `default_coach_person_id` and the external teams are scalar ids of `groups`,
 * `club_core` and `people` (no cross-module relation). `generated_until` is the last day the generator filled.
 * `is_away` marks an away trip (club spec glossary *Coach settlement*, #96): the coach units report counts it and the
 * declaration policy of `away_trip` governs it. `external_fixture_id` is the fixture key of an imported league match
 * (fixture import spec DD-FI03, phase 1 #1853): `v1|<date>|<H or A>|<opponent>`, set by `activities.fixtures.import`
 * for a new or adopted match, replaced when a postponed match is moved, kept when the session is moved by hand, never
 * set by the event form; unique among the group's live activities (partial unique index).
 */
@Entity({ tableName: 'activities_activities' })
@Check({
  name: 'activities_activities_place_or_venue',
  expression: '(default_place_id IS NOT NULL) <> (venue_name IS NOT NULL)',
})
@Check({
  name: 'activities_activities_venue_address_with_name',
  expression: 'venue_address IS NULL OR venue_name IS NOT NULL',
})
@Check({
  name: 'activities_activities_club_event_one_off',
  expression: 'club_event_id IS NULL OR recurrence_rule IS NULL',
})
@Index({
  name: 'activities_activities_fixture_key_unique',
  expression:
    'create unique index "activities_activities_fixture_key_unique" on "activities_activities" ("organization_id", "group_id", "external_fixture_id") where external_fixture_id is not null and deleted_at is null',
})
@Index({ name: 'activities_activities_org_club_event_idx', properties: ['organizationId', 'clubEventId'] })
@Index({ name: 'activities_activities_org_group_active_idx', properties: ['organizationId', 'groupId', 'isActive'] })
@Index({ name: 'activities_activities_org_section_idx', properties: ['organizationId', 'sectionId'] })
@Index({ name: 'activities_activities_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
export class Activity extends ScopedEntityBase {
  [OptionalProps]?:
    | ScopedEntityOptionalProps
    | 'defaultCoachPersonId'
    | 'opponentExternalTeamId'
    | 'invitedExternalTeamIds'
    | 'recurrenceRule'
    | 'endsOn'
    | 'generatedUntil'
    | 'gatheringMinutesBefore'
    | 'confirmByMinutesBefore'
    | 'description'
    | 'publicNotes'
    | 'isActive'
    | 'isAway'
    | 'venueName'
    | 'venueAddress'
    | 'szspEventType'
    | 'szspEventSubtype'
    | 'externalFixtureId'

  @Property({ name: 'section_id', type: 'uuid' })
  sectionId!: string

  @Property({ name: 'group_id', type: 'uuid' })
  groupId!: string

  @Property({ name: 'name', type: 'text' })
  name!: string

  @Property({ name: 'type', type: 'text' })
  type!: ActivityType

  /** The club place of its sessions; null only for a one-off event at a typed venue (REQ-A08, DD-A03). */
  @Property({ name: 'default_place_id', type: 'uuid', nullable: true })
  defaultPlaceId!: string | null

  /**
   * A typed venue outside the club's places (REQ-A08, DD-A03): its name (2–120 characters) and address (5–300). Only
   * a one-off event carries one, exactly one of `default_place_id` and `venue_name` is set (check constraint), and it
   * is never added to the club's places.
   */
  @Property({ name: 'venue_name', type: 'text', nullable: true })
  venueName?: string | null

  @Property({ name: 'venue_address', type: 'text', nullable: true })
  venueAddress?: string | null

  @Property({ name: 'default_coach_person_id', type: 'uuid', nullable: true })
  defaultCoachPersonId?: string | null

  /** The opponent of a `match` or `sparring` (a `groups` external team). */
  @Property({ name: 'opponent_external_team_id', type: 'uuid', nullable: true })
  opponentExternalTeamId?: string | null

  /** The teams invited to a `tournament` (`groups` external teams). */
  @Property({ name: 'invited_external_team_ids', type: 'text[]', columnType: 'uuid[]', defaultRaw: `'{}'` })
  invitedExternalTeamIds: string[] = []

  /** The stored rule text (`FREQ=WEEKLY;…` and an optional `EXDATE:` line); null for a one-off event. */
  @Property({ name: 'recurrence_rule', type: 'text', nullable: true })
  recurrenceRule?: string | null

  /** `YYYY-MM-DD`: the first day of the series, or the day of a one-off event. */
  @Property({ name: 'starts_on', type: 'date' })
  startsOn!: string

  /** `YYYY-MM-DD`: the last day a session may fall on (null = open); a one-off event ends on its last day. */
  @Property({ name: 'ends_on', type: 'date', nullable: true })
  endsOn?: string | null

  /** Wall time in the club zone (`HH:mm:ss`). */
  @Property({ name: 'default_start_time', type: 'time' })
  defaultStartTime!: string

  @Property({ name: 'default_end_time', type: 'time' })
  defaultEndTime!: string

  /** The last day the generator has filled (club spec DD-10); null before the first generation. */
  @Property({ name: 'generated_until', type: 'date', nullable: true })
  generatedUntil?: string | null

  /** The default gathering time of its sessions, in minutes before the start (DD-43); null = none. */
  @Property({ name: 'gathering_minutes_before', type: 'integer', nullable: true })
  gatheringMinutesBefore?: number | null

  /**
   * The default declaration deadline of its sessions, in minutes before the start (REQ-A07, DD-A01); null = none. It
   * has effect only for a `confirm` declaration kind.
   */
  @Property({ name: 'confirm_by_minutes_before', type: 'integer', nullable: true })
  confirmByMinutesBefore?: number | null

  /** Internal: never published (#1576 keeps it off every public response). */
  @Property({ name: 'description', type: 'text', nullable: true })
  description?: string | null

  /**
   * The organiser's public notes on a one-off event (#1576; owner decision item 7 on #1541): plain text of at most
   * 2000 characters (`lib/public-notes.ts`), shown on the public Events page P-06; null for a series and for no notes.
   */
  @Property({ name: 'public_notes', type: 'text', nullable: true })
  publicNotes?: string | null

  @Property({ name: 'is_active', type: 'boolean', default: true })
  isActive: boolean = true

  /** An away trip (#96): its sessions count as trips in the coach units report. */
  @Property({ name: 'is_away', type: 'boolean', default: false })
  isAway: boolean = false

  /**
   * The club event this one-off activity is a part of (club events spec DD-T01, REQ-T02; migration T1): set only by
   * `activities.club_event_parts.create`, only on a one-off activity (check `activities_activities_club_event_one_off`).
   * Such an activity changes only through its part (409 `activity_is_club_event_part`, DD-T02).
   */
  @Property({ name: 'club_event_id', type: 'uuid', nullable: true })
  clubEventId?: string | null

  /**
   * The series' default SZSP event type and subtype (SZSP copy view spec phase 2, REQ-SZ05, DD-SZ05; #1021): codes of
   * the club's `activities_szsp_event_types`, set together; null = the session kind's default.
   */
  @Property({ name: 'szsp_event_type', type: 'text', nullable: true })
  szspEventType?: string | null

  @Property({ name: 'szsp_event_subtype', type: 'text', nullable: true })
  szspEventSubtype?: string | null

  /** The fixture key of an imported league match (DD-FI03, #1853); null for every other activity. At most 250 characters. */
  @Property({ name: 'external_fixture_id', type: 'text', nullable: true })
  externalFixtureId?: string | null
}

/**
 * A club event (club events spec DD-T01, REQ-T01, *Data Models* → `activities_club_events`; migration T1): the shared
 * facts of a tournament or a festival — name, public slug, description, one place (a live active leaf of the club's
 * places, own or external; scalar id of `club_core`), the section it belongs to (null = the whole club), the public
 * switch, the default gathering time and declaration deadline its new parts take, and a status `planned` or
 * `cancelled` with a reason (check `activities_club_events_cancel_reason`). The slug is unique among the club's live
 * club events (partial unique index).
 */
@Entity({ tableName: 'activities_club_events' })
@Check({
  name: 'activities_club_events_cancel_reason',
  expression: `(status = 'cancelled') = (cancel_reason IS NOT NULL)`,
})
@Index({
  name: 'activities_club_events_org_slug_unique',
  expression:
    'create unique index "activities_club_events_org_slug_unique" on "activities_club_events" ("organization_id", "public_slug") where deleted_at is null',
})
@Index({ name: 'activities_club_events_org_section_idx', properties: ['organizationId', 'sectionId'] })
@Index({ name: 'activities_club_events_org_place_idx', properties: ['organizationId', 'placeId'] })
@Index({ name: 'activities_club_events_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
export class ClubEvent extends ScopedEntityBase {
  [OptionalProps]?:
    | ScopedEntityOptionalProps
    | 'sectionId'
    | 'description'
    | 'gatheringMinutesBefore'
    | 'confirmByMinutesBefore'
    | 'isPublic'
    | 'status'
    | 'cancelReason'

  /** The section the event belongs to; null = a whole-club event, managed by the club administrator only. */
  @Property({ name: 'section_id', type: 'uuid', nullable: true })
  sectionId?: string | null

  @Property({ name: 'name', type: 'text' })
  name!: string

  @Property({ name: 'public_slug', type: 'text' })
  publicSlug!: string

  @Property({ name: 'description', type: 'text', nullable: true })
  description?: string | null

  /** The one place of every part (DD-T05): a live active leaf of `club_core_places`, own or external. */
  @Property({ name: 'place_id', type: 'uuid' })
  placeId!: string

  /** Copied to every new part (DD-43). */
  @Property({ name: 'gathering_minutes_before', type: 'integer', nullable: true })
  gatheringMinutesBefore?: number | null

  /** Copied to every new part (REQ-A07). */
  @Property({ name: 'confirm_by_minutes_before', type: 'integer', nullable: true })
  confirmByMinutesBefore?: number | null

  @Property({ name: 'is_public', type: 'boolean', default: false })
  isPublic: boolean = false

  /** `planned` → `cancelled`. */
  @Property({ name: 'status', type: 'text', default: 'planned' })
  status: ClubEventStatus = 'planned'

  @Property({ name: 'cancel_reason', type: 'text', nullable: true })
  cancelReason?: string | null
}

/**
 * A part of a club event (club events spec DD-T01, DD-T04, REQ-T02, *Data Models* → `activities_club_event_parts`;
 * migration T1): what the part shows — title, category label, type, visiting teams (`groups` external team ids). A part
 * with a group owns one one-off activity (`activity_id`, unique among live parts) whose session is the source of truth
 * for its day, time, place, coach and status; an open part (no club group) keeps its own start, end and status here
 * (checks `activities_club_event_parts_kind`, `activities_club_event_parts_open_times`).
 */
@Entity({ tableName: 'activities_club_event_parts' })
@Check({
  name: 'activities_club_event_parts_kind',
  expression:
    '(activity_id IS NOT NULL AND starts_at IS NULL AND ends_at IS NULL AND status IS NULL AND cancel_reason IS NULL) OR (activity_id IS NULL AND starts_at IS NOT NULL AND ends_at IS NOT NULL AND status IS NOT NULL)',
})
@Check({
  name: 'activities_club_event_parts_open_times',
  expression: 'starts_at IS NULL OR ends_at > starts_at',
})
@Index({
  name: 'activities_club_event_parts_activity_unique',
  expression:
    'create unique index "activities_club_event_parts_activity_unique" on "activities_club_event_parts" ("activity_id") where deleted_at is null',
})
@Index({ name: 'activities_club_event_parts_org_event_idx', properties: ['organizationId', 'clubEventId'] })
@Index({ name: 'activities_club_event_parts_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
export class ClubEventPart extends ScopedEntityBase {
  [OptionalProps]?:
    | ScopedEntityOptionalProps
    | 'categoryLabel'
    | 'activityId'
    | 'visitingTeamIds'
    | 'startsAt'
    | 'endsAt'
    | 'status'
    | 'cancelReason'

  @Property({ name: 'club_event_id', type: 'uuid' })
  clubEventId!: string

  /** Copied to the activity's `name`. */
  @Property({ name: 'title', type: 'text' })
  title!: string

  /** A text snapshot (≤ 60), proposed from the group's age category (DD-T03). */
  @Property({ name: 'category_label', type: 'text', nullable: true })
  categoryLabel?: string | null

  /** `tournament` / `match` / `sparring` / `other`; copied to the activity's `type`. */
  @Property({ name: 'type', type: 'text' })
  type!: ActivityType

  /** The part's one-off activity; null for an open part. */
  @Property({ name: 'activity_id', type: 'uuid', nullable: true })
  activityId?: string | null

  /** `groups` external teams (≤ 32); copied to the activity's `invited_external_team_ids`. */
  @Property({ name: 'visiting_team_ids', type: 'text[]', columnType: 'uuid[]', defaultRaw: `'{}'` })
  visitingTeamIds: string[] = []

  /** An open part's own start and end; null for a part with a group. */
  @Property({ name: 'starts_at', type: Date, nullable: true })
  startsAt?: Date | null

  @Property({ name: 'ends_at', type: Date, nullable: true })
  endsAt?: Date | null

  /** An open part's own status (`planned` / `cancelled`); null for a part with a group. */
  @Property({ name: 'status', type: 'text', nullable: true })
  status?: ClubEventStatus | null

  @Property({ name: 'cancel_reason', type: 'text', nullable: true })
  cancelReason?: string | null
}

/**
 * A file of a club event (club events spec DD-T10, REQ-T08, *Data Models* → `activities_club_event_files`; migration
 * T2; #379): the poster (one live per event, partial unique index `activities_club_event_files_poster_unique`) or a
 * funder's logo with the funder's name (check `activities_club_event_files_funder_name`), on the place-files pattern of
 * `club_core`: the bytes live in the platform `attachments` module (owner `activities:club_event`, assignment
 * `activities:club_event_file`), this row keeps the attachment id, a snapshot of the name, type and size, and the
 * logos' upload order.
 *
 * Event photos spec (DD-I02, *Data Models*; #872): the kinds `photo` and `graphic` are the event's **pictures**, with a
 * required description (the alternative text), the people confirmation and the publication of a manager. A picture's
 * bytes have the owner `activities:club_event_picture` (record = this row's id) as their only assignment (DD-I12), so
 * deleting a picture releases them; its marks live in `activities_club_event_file_people`. Whether a picture is public
 * is decided on every read (BR-I01), never stored.
 */
@Entity({ tableName: 'activities_club_event_files' })
@Check({
  name: 'activities_club_event_files_funder_name',
  expression: `(kind = 'funder_logo') = (funder_name IS NOT NULL)`,
})
@Check({
  name: 'activities_club_event_files_picture_description',
  expression: `(kind IN ('photo', 'graphic')) = (description IS NOT NULL)`,
})
@Index({
  name: 'activities_club_event_files_published_pictures_idx',
  expression:
    'create index "activities_club_event_files_published_pictures_idx" on "activities_club_event_files" ("organization_id", "club_event_id") where kind in (\'photo\', \'graphic\') and published_at is not null and deleted_at is null',
})
@Index({
  name: 'activities_club_event_files_poster_unique',
  expression:
    'create unique index "activities_club_event_files_poster_unique" on "activities_club_event_files" ("organization_id", "club_event_id") where kind = \'poster\' and deleted_at is null',
})
@Unique({ name: 'activities_club_event_files_attachment_unique', properties: ['attachmentId'] })
@Index({
  name: 'activities_club_event_files_org_event_kind_idx',
  properties: ['organizationId', 'clubEventId', 'kind'],
})
@Index({ name: 'activities_club_event_files_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
export class ClubEventFile extends ScopedEntityBase {
  [OptionalProps]?:
    | ScopedEntityOptionalProps
    | 'funderName'
    | 'position'
    | 'description'
    | 'peopleConfirmedAt'
    | 'peopleConfirmedByPersonId'
    | 'publishedAt'
    | 'publishedByPersonId'

  @Property({ name: 'club_event_id', type: 'uuid' })
  clubEventId!: string

  @Property({ name: 'attachment_id', type: 'uuid' })
  attachmentId!: string

  /** `poster` | `funder_logo`. */
  @Property({ name: 'kind', type: 'varchar', length: 16 })
  kind!: ClubEventFileKind

  /** The funder's name (2–120), the logo's alternative text; null for the poster. */
  @Property({ name: 'funder_name', type: 'text', nullable: true })
  funderName?: string | null

  @Property({ name: 'file_name', type: 'text' })
  fileName!: string

  @Property({ name: 'mime_type', type: 'text' })
  mimeType!: string

  @Property({ name: 'file_size', type: 'int' })
  fileSize!: number

  /** The logos' and the pictures' upload order, 0-based; 0 for the poster. */
  @Property({ name: 'position', type: 'int', default: 0 })
  position: number = 0

  /** A picture's description (2–200), its alternative text; null for the poster and the logos. */
  @Property({ name: 'description', type: 'text', nullable: true })
  description?: string | null

  /** When a manager confirmed the marks of a photo, or that a graphic shows nobody (REQ-I03); a mark change clears it. */
  @Property({ name: 'people_confirmed_at', type: Date, nullable: true })
  peopleConfirmedAt?: Date | null

  @Property({ name: 'people_confirmed_by_person_id', type: 'uuid', nullable: true })
  peopleConfirmedByPersonId?: string | null

  /** When a manager published the picture (staff's intention; public only under BR-I01). */
  @Property({ name: 'published_at', type: Date, nullable: true })
  publishedAt?: Date | null

  @Property({ name: 'published_by_person_id', type: 'uuid', nullable: true })
  publishedByPersonId?: string | null
}

/**
 * A person marked on a photo of a club event (event photos spec DD-I03, *Data Models* →
 * `activities_club_event_file_people`; #872): a club person by id (no relation to `people`), never shown publicly.
 * The marks of a photo are replaced as a set by `activities.club_event_files.set_people` (the command log keeps the
 * set before), and are deleted with their picture.
 */
@Entity({ tableName: 'activities_club_event_file_people' })
@Unique({ name: 'activities_club_event_file_people_unique', properties: ['fileId', 'personId'] })
@Index({ name: 'activities_club_event_file_people_org_person_idx', properties: ['organizationId', 'personId'] })
@Index({ name: 'activities_club_event_file_people_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
export class ClubEventFilePerson {
  [OptionalProps]?: 'createdAt' | 'createdByPersonId'

  @PrimaryKey({ type: 'uuid', defaultRaw: 'gen_random_uuid()' })
  id!: string

  @Property({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string

  @Property({ name: 'organization_id', type: 'uuid' })
  organizationId!: string

  @Property({ name: 'file_id', type: 'uuid' })
  fileId!: string

  @Property({ name: 'person_id', type: 'uuid' })
  personId!: string

  @Property({ name: 'created_at', type: Date, onCreate: () => new Date() })
  createdAt: Date = new Date()

  @Property({ name: 'created_by_person_id', type: 'uuid', nullable: true })
  createdByPersonId?: string | null
}

/**
 * A session — one occurrence of an activity (club spec glossary *Session*, *Data Models* → `activities_occurrences`):
 * its slot `occurrence_date` (the club-zone day the series generated it for; a moved session keeps its slot), its
 * instants, place, coach and status. `is_detached` marks a session moved or edited by hand: a series change never
 * touches it again (DD-10, DD-G03). `needs_reschedule` marks a session the daily generator created over a conflict it
 * could not refuse. `group_id` and `section_id` repeat the activity's, so the record scope filters sessions without a
 * join. The partial unique index keeps one live generated session per slot, so a retried generator creates nothing.
 */
@Entity({ tableName: 'activities_occurrences' })
@Check({
  name: 'activities_occurrences_place_or_venue',
  expression: '(place_id IS NOT NULL) <> (venue_name IS NOT NULL)',
})
@Check({
  name: 'activities_occurrences_venue_address_with_name',
  expression: 'venue_address IS NULL OR venue_name IS NOT NULL',
})
@Check({
  name: 'activities_occurrences_score_pair',
  expression:
    '(score_home IS NULL) = (score_away IS NULL) AND (score_home IS NULL OR score_home BETWEEN 0 AND 99) AND (score_away IS NULL OR score_away BETWEEN 0 AND 99)',
})
@Index({
  name: 'activities_occurrences_slot_unique',
  expression:
    'create unique index "activities_occurrences_slot_unique" on "activities_occurrences" ("activity_id", "occurrence_date") where deleted_at is null and is_detached = false',
})
@Index({ name: 'activities_occurrences_org_place_start_idx', properties: ['organizationId', 'placeId', 'startAt'] })
@Index({
  name: 'activities_occurrences_org_coach_start_idx',
  properties: ['organizationId', 'coachPersonId', 'startAt'],
})
@Index({ name: 'activities_occurrences_org_status_start_idx', properties: ['organizationId', 'status', 'startAt'] })
@Index({ name: 'activities_occurrences_org_group_start_idx', properties: ['organizationId', 'groupId', 'startAt'] })
@Index({ name: 'activities_occurrences_org_activity_idx', properties: ['organizationId', 'activityId'] })
@Index({ name: 'activities_occurrences_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
export class Occurrence extends ScopedEntityBase {
  [OptionalProps]?:
    | ScopedEntityOptionalProps
    | 'coachPersonId'
    | 'status'
    | 'cancelReason'
    | 'isDetached'
    | 'needsReschedule'
    | 'gatheringMinutesBefore'
    | 'confirmByMinutesBefore'
    | 'venueName'
    | 'venueAddress'
    | 'scoreHome'
    | 'scoreAway'
    | 'resultNote'
    | 'szspPlannedAt'
    | 'szspPlannedByPersonId'
    | 'szspPlannedFingerprint'
    | 'szspEventType'
    | 'szspEventSubtype'
    | 'szspCopiedAt'
    | 'szspCopiedByPersonId'
    | 'szspCopiedFingerprint'
    | 'szspLockRemindedAt'
    | 'szspOutlineRemindedAt'
    | 'completedByPersonId'
    | 'completedAt'
    | 'cancelledAt'

  @Property({ name: 'activity_id', type: 'uuid' })
  activityId!: string

  @Property({ name: 'group_id', type: 'uuid' })
  groupId!: string

  @Property({ name: 'section_id', type: 'uuid' })
  sectionId!: string

  /** `YYYY-MM-DD`: the series slot (club-zone date). */
  @Property({ name: 'occurrence_date', type: 'date' })
  occurrenceDate!: string

  @Property({ name: 'start_at', type: Date })
  startAt!: Date

  @Property({ name: 'end_at', type: Date })
  endAt!: Date

  /** The club place; null only at a typed venue, which no place's schedule shows (REQ-A08). */
  @Property({ name: 'place_id', type: 'uuid', nullable: true })
  placeId!: string | null

  /** The typed venue copied from its one-off activity (REQ-A08, DD-A03); exactly one of a place and a venue. */
  @Property({ name: 'venue_name', type: 'text', nullable: true })
  venueName?: string | null

  @Property({ name: 'venue_address', type: 'text', nullable: true })
  venueAddress?: string | null

  @Property({ name: 'coach_person_id', type: 'uuid', nullable: true })
  coachPersonId?: string | null

  @Property({ name: 'status', type: 'text', default: 'planned' })
  status: OccurrenceStatus = 'planned'

  @Property({ name: 'cancel_reason', type: 'text', nullable: true })
  cancelReason?: string | null

  @Property({ name: 'is_detached', type: 'boolean', default: false })
  isDetached: boolean = false

  @Property({ name: 'needs_reschedule', type: 'boolean', default: false })
  needsReschedule: boolean = false

  /**
   * The session's gathering time in minutes before `start_at` (DD-43): copied from the activity by the planner,
   * overridden by a session edit; read as the instant `gatheringAt`, so a moved session keeps its offset.
   */
  @Property({ name: 'gathering_minutes_before', type: 'integer', nullable: true })
  gatheringMinutesBefore?: number | null

  /**
   * The session's declaration deadline in minutes before `start_at` (REQ-A07, DD-A01): copied from the activity by
   * the planner, set by a session edit, kept when the session moves; read as the instant `confirmBy`.
   */
  @Property({ name: 'confirm_by_minutes_before', type: 'integer', nullable: true })
  confirmByMinutesBefore?: number | null

  /**
   * The score of a match or sparring (REQ-A15, Q-A21; migration C): the club's team first ("home") unless the activity
   * is away; both or neither, 0–99 (check `activities_occurrences_score_pair`), with an optional note.
   */
  @Property({ name: 'score_home', type: 'smallint', nullable: true })
  scoreHome?: number | null

  @Property({ name: 'score_away', type: 'smallint', nullable: true })
  scoreAway?: number | null

  @Property({ name: 'result_note', type: 'text', nullable: true })
  resultNote?: string | null

  /**
   * The "planned in SZSP" mark (SZSP copy view spec REQ-SZ03, DD-SZ06…DD-SZ08; #1020): when and by whom the session was
   * ticked as entered in PZPN's SZSP, with the fingerprint of the values the view showed then (`v1:` + SHA-256). Set and
   * cleared together by `activities.szsp.mark` with a plain update that leaves `updated_at` as it is.
   */
  @Property({ name: 'szsp_planned_at', type: Date, nullable: true })
  szspPlannedAt?: Date | null

  @Property({ name: 'szsp_planned_by_person_id', type: 'uuid', nullable: true })
  szspPlannedByPersonId?: string | null

  @Property({ name: 'szsp_planned_fingerprint', type: 'text', nullable: true })
  szspPlannedFingerprint?: string | null

  /**
   * The "copied to SZSP" mark of the session's attendance (SZSP copy view spec REQ-SZ08, DD-SZ06…DD-SZ08; #1022): when
   * and by whom the attendance was ticked as copied into SZSP, with the fingerprint of the statuses the view showed
   * (`v1:` + SHA-256 of the sorted `personId:status` pairs). Written like the planned mark, without `updated_at`.
   */
  @Property({ name: 'szsp_copied_at', type: Date, nullable: true })
  szspCopiedAt?: Date | null

  @Property({ name: 'szsp_copied_by_person_id', type: 'uuid', nullable: true })
  szspCopiedByPersonId?: string | null

  @Property({ name: 'szsp_copied_fingerprint', type: 'text', nullable: true })
  szspCopiedFingerprint?: string | null

  /**
   * When the hourly `activities:szsp-deadline-reminders` job reminded about SZSP's attendance lock of this session
   * (REQ-SZ09, DD-SZ10; #1022): set once, in the transaction that queues the digest; never touches `updated_at`.
   */
  @Property({ name: 'szsp_lock_reminded_at', type: Date, nullable: true })
  szspLockRemindedAt?: Date | null

  /**
   * When the outline part of `activities:szsp-deadline-reminders` reminded that this session has no outline before
   * SZSP's outline deadline (REQ-SZ10, DD-SZ10; #1023): set once, with the digest; never touches `updated_at`.
   */
  @Property({ name: 'szsp_outline_reminded_at', type: Date, nullable: true })
  szspOutlineRemindedAt?: Date | null

  /**
   * The session's own SZSP event type and subtype (SZSP copy view spec phase 2, REQ-SZ05, DD-SZ05; #1021), set together
   * by a session edit; null = the series' pair, else the session kind's default.
   */
  @Property({ name: 'szsp_event_type', type: 'text', nullable: true })
  szspEventType?: string | null

  @Property({ name: 'szsp_event_subtype', type: 'text', nullable: true })
  szspEventSubtype?: string | null

  /**
   * Who closed the session and when (coach substitutions spec REQ-CS05, DD-CS07; #1582): set by
   * `activities.attendance.mark` with `complete: true`, cleared by `activities.occurrences.reopen` (whose undo restores
   * them). Null on a session closed before they were recorded, and the person is null for an account without one.
   */
  @Property({ name: 'completed_by_person_id', type: 'uuid', nullable: true })
  completedByPersonId?: string | null

  @Property({ name: 'completed_at', type: Date, nullable: true })
  completedAt?: Date | null

  /**
   * When the session was cancelled (#1781): set to the command time by every command that moves it to `cancelled`,
   * cleared by every command that brings it back to `planned`. Null on a session that is not cancelled, and on one
   * cancelled before it was recorded (unknown; no backfill).
   */
  @Property({ name: 'cancelled_at', type: Date, nullable: true })
  cancelledAt?: Date | null
}

/**
 * One entry of the club's SZSP event type and subtype dictionary (SZSP copy view spec phase 2, REQ-SZ05; owner decision
 * on #1021, 2026-12-02): a type (`parent_code` null) or a subtype of a type, with its label as SZSP shows it, whether it
 * counts for coach pay, whether SZSP treats it as a training or a match, the topic it proposes and its order. Seeded
 * from the provisional default (`lib/szsp-dictionary.ts`) when the club turns PZPN certification on; edited by the club
 * administrator. Sessions and series store the code, so an entry is never deleted, only deactivated; the code never
 * changes. One live entry per club and code (partial unique index).
 */
@Entity({ tableName: 'activities_szsp_event_types' })
@Check({
  name: 'activities_szsp_event_types_kind',
  expression: `kind in ('training', 'match')`,
})
@Index({
  name: 'activities_szsp_event_types_code_unique',
  expression:
    'create unique index "activities_szsp_event_types_code_unique" on "activities_szsp_event_types" ("organization_id", "code") where deleted_at is null',
})
@Index({ name: 'activities_szsp_event_types_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
export class SzspEventType extends ScopedEntityBase {
  [OptionalProps]?: ScopedEntityOptionalProps | 'parentCode' | 'topic' | 'isActive' | 'billable' | 'position'

  @Property({ name: 'code', type: 'text' })
  code!: string

  @Property({ name: 'label', type: 'text' })
  label!: string

  /** The code of the type this subtype belongs to; null for a type. */
  @Property({ name: 'parent_code', type: 'text', nullable: true })
  parentCode?: string | null

  @Property({ name: 'billable', type: 'boolean', default: false })
  billable: boolean = false

  /** `training` / `match` (check `activities_szsp_event_types_kind`). */
  @Property({ name: 'kind', type: 'text' })
  kind!: SzspEventKind

  @Property({ name: 'topic', type: 'text', nullable: true })
  topic?: string | null

  @Property({ name: 'is_active', type: 'boolean', default: true })
  isActive: boolean = true

  @Property({ name: 'position', type: 'integer', default: 0 })
  position: number = 0
}

/**
 * The declaration and the actual attendance of one participant for one session (club spec glossary *Declaration*,
 * *Actual attendance*, *Data Models* → `activities_attendances`; REQ-007; #32): `declared` with who declared it and
 * when, `declaration_status` (`final`, or `pending_guardian` until the guardian decides or `pending_until` passes and
 * the policy's `timeout_outcome` applies — the two columns the expiry job needs without re-resolving the policy), the
 * guardian's decision instant, and — from #33 — the actual attendance with who marked it. One live row per session
 * and person (partial unique index; the declare command upserts it). `occurrence_id` and `person_id` are scalar ids.
 */
@Entity({ tableName: 'activities_attendances' })
@Index({
  name: 'activities_attendances_occurrence_person_unique',
  expression:
    'create unique index "activities_attendances_occurrence_person_unique" on "activities_attendances" ("occurrence_id", "person_id") where deleted_at is null',
})
@Index({ name: 'activities_attendances_org_occurrence_idx', properties: ['organizationId', 'occurrenceId'] })
@Index({ name: 'activities_attendances_org_person_idx', properties: ['organizationId', 'personId'] })
@Index({
  name: 'activities_attendances_org_status_pending_idx',
  properties: ['organizationId', 'declarationStatus', 'pendingUntil'],
})
@Index({ name: 'activities_attendances_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
@Index({ name: 'activities_attendances_org_notice_idx', properties: ['organizationId', 'absenceNoticeId'] })
export class Attendance extends ScopedEntityBase {
  [OptionalProps]?:
    | ScopedEntityOptionalProps
    | 'declared'
    | 'declaredByPersonId'
    | 'declaredAt'
    | 'declarationStatus'
    | 'guardianDecidedAt'
    | 'pendingUntil'
    | 'timeoutOutcome'
    | 'actual'
    | 'markedByPersonId'
    | 'markedAsRole'
    | 'source'
    | 'szspStatusOverride'
    | 'absenceNoticeId'

  @Property({ name: 'occurrence_id', type: 'uuid' })
  occurrenceId!: string

  @Property({ name: 'person_id', type: 'uuid' })
  personId!: string

  /** `yes` / `no` / `unknown`. */
  @Property({ name: 'declared', type: 'text', default: 'unknown' })
  declared: Declared = 'unknown'

  @Property({ name: 'declared_by_person_id', type: 'uuid', nullable: true })
  declaredByPersonId?: string | null

  @Property({ name: 'declared_at', type: Date, nullable: true })
  declaredAt?: Date | null

  /** `final` / `pending_guardian` / `rejected_by_guardian` (`lib/policy.ts` `declarationTransitions`). */
  @Property({ name: 'declaration_status', type: 'text', default: 'final' })
  declarationStatus: DeclarationStatus = 'final'

  @Property({ name: 'guardian_decided_at', type: Date, nullable: true })
  guardianDecidedAt?: Date | null

  /** The instant a `pending_guardian` declaration expires (declared at + the policy's `confirm_timeout_hours`). */
  @Property({ name: 'pending_until', type: Date, nullable: true })
  pendingUntil?: Date | null

  /** The policy's `default_after_timeout` copied at declaration time: `declared` → final, `rejected` → rejected. */
  @Property({ name: 'timeout_outcome', type: 'text', nullable: true })
  timeoutOutcome?: TimeoutDefault | null

  /** `present` / `absent` / `late`; null until the coach checks the session off (#33). */
  @Property({ name: 'actual', type: 'text', nullable: true })
  actual?: ActualAttendance | null

  @Property({ name: 'marked_by_person_id', type: 'uuid', nullable: true })
  markedByPersonId?: string | null

  @Property({ name: 'marked_as_role', type: 'text', nullable: true })
  markedAsRole?: string | null

  /** `app` (a member), `link` (REQ-017), `staff`, `notice` (written by an absence notice, D-059). */
  @Property({ name: 'source', type: 'text', default: 'app' })
  source: DeclarationSource = 'app'

  /**
   * The absence notice whose "no" this declaration is (absence notices spec DD-AN02; #1420): set only while the row
   * holds the notice's declaration — any other declaration of the row clears it. Scalar id of
   * `activities_absence_notices`.
   */
  @Property({ name: 'absence_notice_id', type: 'uuid', nullable: true })
  absenceNoticeId?: string | null

  /**
   * The coordinator's SZSP status of this player at this session (SZSP copy view spec REQ-SZ07, DD-SZ12; #1022):
   * `present` / `excused` / `absent`, shown in the "Do SZSP" view instead of the status mapped from `actual` and the
   * declaration. A copy aid only: it never changes `actual` or `declared`. Who and when are in the action log of
   * `activities.szsp.attendance_override`.
   */
  @Property({ name: 'szsp_status_override', type: 'text', nullable: true })
  szspStatusOverride?: SzspAttendanceStatus | null
}

/**
 * An absence notice (absence notices spec *Data Models*, D-059; phase 1, #1420): one person away for one session, a
 * range of club-zone dates or until further notice, with a category and an optional note (encrypted, `encryption.ts`).
 * Applying it writes a `no` declaration linked by `activities_attendances.absence_notice_id` into every covered session
 * (`lib/absence-notices.ts`, `services/absence-notices.ts`). `person_id`, `reported_by_person_id`, `occurrence_id` and
 * `closed_by_person_id` are scalar ids. `updated_at` is the optimistic-lock version.
 */
@Entity({ tableName: 'activities_absence_notices' })
@Index({ name: 'activities_absence_notices_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
@Index({
  name: 'activities_absence_notices_org_person_status_idx',
  properties: ['organizationId', 'personId', 'status'],
})
@Index({ name: 'activities_absence_notices_org_status_ends_idx', properties: ['organizationId', 'status', 'endsOn'] })
@Check({
  name: 'activities_absence_notices_kind',
  expression: "kind in ('session', 'range', 'open')",
})
@Check({
  name: 'activities_absence_notices_status',
  expression: "status in ('active', 'ended', 'withdrawn')",
})
export class AbsenceNotice extends ScopedEntityBase {
  [OptionalProps]?:
    | ScopedEntityOptionalProps
    | 'reportedByPersonId'
    | 'occurrenceId'
    | 'endsOn'
    | 'expectedReturnOn'
    | 'category'
    | 'note'
    | 'status'
    | 'closedAt'
    | 'closedByPersonId'
    | 'closeReason'
    | 'lastRemindedAt'
    | 'categoryClearedAt'

  @Property({ name: 'person_id', type: 'uuid' })
  personId!: string

  /** The person who reported it (null only for an administrator account without a person of the club). */
  @Property({ name: 'reported_by_person_id', type: 'uuid', nullable: true })
  reportedByPersonId?: string | null

  /** `self` / `guardian` / `staff`. */
  @Property({ name: 'reported_as', type: 'text' })
  reportedAs!: AbsenceReportedAs

  /** `session` / `range` / `open`. */
  @Property({ name: 'kind', type: 'text' })
  kind!: AbsenceNoticeKind

  /** The one session of a `session` notice. */
  @Property({ name: 'occurrence_id', type: 'uuid', nullable: true })
  occurrenceId?: string | null

  /** `YYYY-MM-DD` (club zone), inclusive. */
  @Property({ name: 'starts_on', type: 'date' })
  startsOn!: string

  /** `YYYY-MM-DD` (club zone), inclusive; null for an `open` notice that is still active. */
  @Property({ name: 'ends_on', type: 'date', nullable: true })
  endsOn?: string | null

  @Property({ name: 'expected_return_on', type: 'date', nullable: true })
  expectedReturnOn?: string | null

  /** `injury` / `illness` / `other`; null after retention (phase 2). */
  @Property({ name: 'category', type: 'text', nullable: true })
  category?: AbsenceCategory | null

  /** At most 200 characters; encrypted at rest. */
  @Property({ name: 'note', type: 'text', nullable: true })
  note?: string | null

  /** `active` / `ended` / `withdrawn`. */
  @Property({ name: 'status', type: 'text', default: 'active' })
  status: AbsenceNoticeStatus = 'active'

  @Property({ name: 'closed_at', type: Date, nullable: true })
  closedAt?: Date | null

  @Property({ name: 'closed_by_person_id', type: 'uuid', nullable: true })
  closedByPersonId?: string | null

  /** Why it was withdrawn (at most 200 characters); encrypted at rest. */
  @Property({ name: 'close_reason', type: 'text', nullable: true })
  closeReason?: string | null

  @Property({ name: 'last_reminded_at', type: Date, nullable: true })
  lastRemindedAt?: Date | null

  @Property({ name: 'category_cleared_at', type: Date, nullable: true })
  categoryClearedAt?: Date | null
}

/**
 * Who declares for a minor with an account, per scope (club spec glossary *Declaration policy*, *Data Models* →
 * `activities_attendance_policies`; D-006; #32): `club`, `group` (with `group_id`), `away_trip` or `activity_type`
 * (with `activity_type`); the mode, the confirmation limit and what applies after it. One live row per scope, group
 * and type (partial unique index over the coalesced keys); the defaults are seeded by `setup.ts`. What is declared is
 * the club setting `declaration_kinds`, not a policy (D-026).
 */
@Entity({ tableName: 'activities_attendance_policies' })
@Index({
  name: 'activities_attendance_policies_scope_unique',
  expression:
    'create unique index "activities_attendance_policies_scope_unique" on "activities_attendance_policies" ("organization_id", "scope", coalesce("group_id"::text, \'\'), coalesce("activity_type", \'\')) where deleted_at is null',
})
@Index({ name: 'activities_attendance_policies_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
export class AttendancePolicy extends ScopedEntityBase {
  [OptionalProps]?:
    ScopedEntityOptionalProps | 'groupId' | 'activityType' | 'confirmTimeoutHours' | 'defaultAfterTimeout'

  /** `club` / `group` / `away_trip` / `activity_type`. */
  @Property({ name: 'scope', type: 'text' })
  scope!: PolicyScope

  /** A `groups` group id for the `group` scope (scalar). */
  @Property({ name: 'group_id', type: 'uuid', nullable: true })
  groupId?: string | null

  @Property({ name: 'activity_type', type: 'text', nullable: true })
  activityType?: ActivityType | null

  /** `immediate` / `guardian_confirm` / `guardian_only`. */
  @Property({ name: 'minor_declaration_mode', type: 'text' })
  minorDeclarationMode!: MinorDeclarationMode

  @Property({ name: 'confirm_timeout_hours', type: 'integer', default: 24 })
  confirmTimeoutHours: number = 24

  /** `declared` / `rejected`. */
  @Property({ name: 'default_after_timeout', type: 'text', default: 'declared' })
  defaultAfterTimeout: TimeoutDefault = 'declared'
}

/**
 * One read of guardian contacts by a coach (club spec *Data Models* → `activities_contact_access_log`, REQ-037, DD-39;
 * foundation II P-27, P-28; #34): who read, in which role, for which session or which group and which guardians, and
 * why — ids only, never the phone or e-mail read. A read from a session's attendance list names the session
 * (`occurrence_id`), a read from the coach's group page names the group (`group_id`, #1801); exactly one of them is set.
 * Append-only: written by `auditedRead` and committed before the contacts are returned; the `foundation` guard refuses
 * an update or a delete (409 `append_only`).
 */
@Entity({ tableName: 'activities_contact_access_log' })
@Check({
  name: 'activities_contact_access_log_session_or_group',
  expression: '(occurrence_id IS NOT NULL) <> (group_id IS NOT NULL)',
})
@Index({
  name: 'activities_contact_access_log_org_occurrence_created_idx',
  properties: ['organizationId', 'occurrenceId', 'createdAt'],
})
@Index({
  name: 'activities_contact_access_log_org_group_created_idx',
  properties: ['organizationId', 'groupId', 'createdAt'],
})
@Index({ name: 'activities_contact_access_log_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
export class ContactAccessLog extends AppendOnlyEntityBase {
  [OptionalProps]?: AppendOnlyEntityOptionalProps | 'occurrenceId' | 'groupId'

  @Property({ name: 'actor_user_id', type: 'uuid' })
  actorUserId!: string

  /** The acting role of the read (`coach`). */
  @Property({ name: 'acting_role', type: 'text' })
  actingRole!: string

  /** The session whose attendance list the read came from; null for a read from the group page. */
  @Property({ name: 'occurrence_id', type: 'uuid', nullable: true })
  occurrenceId?: string | null

  /** The group whose page the read came from (#1801); null for a read from a session. */
  @Property({ name: 'group_id', type: 'uuid', nullable: true })
  groupId?: string | null

  /** `people:person`. */
  @Property({ name: 'resource_kind', type: 'text' })
  resourceKind!: string

  /** The guardians whose contacts the read returned (may be empty). */
  @Property({ name: 'resource_ids', type: 'text[]', columnType: 'uuid[]' })
  resourceIds!: string[]

  /** `coach_contacts`. */
  @Property({ name: 'purpose', type: 'text' })
  purpose!: string
}

/**
 * One change of a session's coach (club spec glossary *Substitution*, *Data Models* → `activities_substitution_entries`,
 * DD-12, REQ-008; E06-S13 #95): the assigned coach reported an absence (`absence_reported`, the session is left without
 * a coach), the coordinator or administrator assigned a substitute (`substitute_assigned`) or gave the session back to
 * its own coach (`coach_restored`). The previous and the new coach, who decided it and in which role, and an optional
 * reason (encrypted, `encryption.ts`). Append-only: the `foundation` guard refuses an update or a delete (409
 * `append_only`); a correction is a new entry. `occurrence_id` and the person ids are scalar ids.
 */
@Entity({ tableName: 'activities_substitution_entries' })
@Index({ name: 'activities_substitution_entries_org_occurrence_idx', properties: ['organizationId', 'occurrenceId'] })
@Index({ name: 'activities_substitution_entries_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
export class SubstitutionEntry extends AppendOnlyEntityBase {
  [OptionalProps]?: AppendOnlyEntityOptionalProps | 'previousCoachPersonId' | 'newCoachPersonId' | 'reason'

  @Property({ name: 'occurrence_id', type: 'uuid' })
  occurrenceId!: string

  @Property({ name: 'previous_coach_person_id', type: 'uuid', nullable: true })
  previousCoachPersonId?: string | null

  @Property({ name: 'new_coach_person_id', type: 'uuid', nullable: true })
  newCoachPersonId?: string | null

  /** `absence_reported` / `substitute_assigned` / `coach_restored` / `coach_corrected` (a closed session, #1582). */
  @Property({ name: 'kind', type: 'text' })
  kind!: SubstitutionKind

  @Property({ name: 'reason', type: 'text', nullable: true })
  reason?: string | null

  @Property({ name: 'decided_by_person_id', type: 'uuid' })
  decidedByPersonId!: string

  /** The role the decision was taken in (`coach`, `coordinator`, `club_admin`). */
  @Property({ name: 'acting_role', type: 'text' })
  actingRole!: string
}

/**
 * A coach-to-coach cover request (coach substitutions spec *Data Models* → `activities_cover_requests`, phase 1, #1581):
 * the session's coach asks a colleague to run one planned session; a free candidate accepts; a confirmer (or the club
 * setting `cover_confirmation = automatic`) confirms, which writes an ordinary substitution entry
 * (`substitution_entry_id`). At most one `open` or `accepted` request per session (partial unique index, DD-CS03). The
 * note is encrypted (`encryption.ts`). `occurrence_id` and the person ids are scalar ids. `updated_at` is the version.
 */
@Entity({ tableName: 'activities_cover_requests' })
@Index({ name: 'activities_cover_requests_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
@Index({
  name: 'activities_cover_requests_org_status_occurrence_idx',
  properties: ['organizationId', 'status', 'occurrenceId'],
})
@Index({
  name: 'activities_cover_requests_active_unique',
  expression:
    'create unique index "activities_cover_requests_active_unique" on "activities_cover_requests" ("organization_id", "occurrence_id") where status in (\'open\', \'accepted\')',
})
@Check({
  name: 'activities_cover_requests_status',
  expression: "status in ('open', 'accepted', 'confirmed', 'withdrawn', 'declined', 'expired', 'superseded')",
})
export class CoverRequest extends ScopedEntityBase {
  [OptionalProps]?:
    | ScopedEntityOptionalProps
    | 'note'
    | 'status'
    | 'acceptedByPersonId'
    | 'acceptedAt'
    | 'decidedByPersonId'
    | 'decidedAt'
    | 'actingRole'
    | 'substitutionEntryId'
    | 'coordinatorNotifiedAt'

  @Property({ name: 'occurrence_id', type: 'uuid' })
  occurrenceId!: string

  /** The session's coach when they asked. */
  @Property({ name: 'requested_by_person_id', type: 'uuid' })
  requestedByPersonId!: string

  /** Up to 200 characters for the colleagues; encrypted. */
  @Property({ name: 'note', type: 'text', nullable: true })
  note?: string | null

  @Property({ name: 'status', type: 'text', default: 'open' })
  status: CoverRequestStatus = 'open'

  @Property({ name: 'accepted_by_person_id', type: 'uuid', nullable: true })
  acceptedByPersonId?: string | null

  @Property({ name: 'accepted_at', type: Date, nullable: true })
  acceptedAt?: Date | null

  /** Who ended the request (confirmer, decliner, the requester who withdrew, the acceptor under `automatic`). */
  @Property({ name: 'decided_by_person_id', type: 'uuid', nullable: true })
  decidedByPersonId?: string | null

  @Property({ name: 'decided_at', type: Date, nullable: true })
  decidedAt?: Date | null

  @Property({ name: 'acting_role', type: 'text', nullable: true })
  actingRole?: string | null

  /** The substitution entry the confirmation wrote. */
  @Property({ name: 'substitution_entry_id', type: 'uuid', nullable: true })
  substitutionEntryId?: string | null

  /** When the coordinators were told the request is still open 24 hours before (BR-CS5; once). */
  @Property({ name: 'coordinator_notified_at', type: Date, nullable: true })
  coordinatorNotifiedAt?: Date | null
}

const declarationTokenColumns = tokenLinkColumns({ use: 'until_expiry' })

/**
 * A personal declaration link (club spec REQ-017, *Data Models* → `activities_declaration_tokens`; foundation P-10,
 * DD-35): the hash of the raw token (the raw token exists only in the e-mail), the person it was sent to — a guardian
 * of participants of the session or a participant — and the session. Usable until `expires_at` (the end of the session
 * at the latest) any number of times (`used_count`, `last_used_at`); never edited. What the link may declare is not
 * stored: each redemption recomputes the person's current grants. `guardian_person_id` and `occurrence_id` are scalar
 * ids.
 */
@Entity({ tableName: 'activities_declaration_tokens' })
@Index({ name: 'activities_declaration_tokens_org_occurrence_idx', properties: ['organizationId', 'occurrenceId'] })
@Index({ name: 'activities_declaration_tokens_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
export class DeclarationToken extends ScopedEntityBase {
  [OptionalProps]?: ScopedEntityOptionalProps | 'usedCount' | 'lastUsedAt'

  @Property(declarationTokenColumns.tokenHash)
  tokenHash!: string

  @Property(declarationTokenColumns.expiresAt)
  expiresAt!: Date

  @Property(declarationTokenColumns.usedCount)
  usedCount: number = 0

  @Property(declarationTokenColumns.lastUsedAt)
  lastUsedAt?: Date | null

  /** The person the link was sent to (`people_persons`): a guardian of participants, or a participant. */
  @Property({ name: 'guardian_person_id', type: 'uuid' })
  guardianPersonId!: string

  @Property({ name: 'occurrence_id', type: 'uuid' })
  occurrenceId!: string
}

const calendarFeedColumns = tokenLinkColumns({ use: 'until_expiry' })

/**
 * A member's personal calendar subscription feed (calendar subscription feed spec *Data Models* →
 * `activities_calendar_feeds`, DD-CF01…DD-CF04; foundation P-10; #1827): the hash of the raw token in the feed's
 * address (the raw token exists only in the create or reissue response and the member's calendar app), the platform
 * user it reads for (a scalar id), the perspectives and the two content options. At most one live feed per user and
 * club (partial unique index); a revoked feed is soft-deleted (`deleted_at`), and dead feeds are purged 30 days later
 * (S9.5). Nothing about a session is ever stored here: every read is computed from the live records. `used_count` and
 * `last_used_at` stay unused (a feed never redeems); `last_read_on` is the club-zone date of the latest read, written
 * at most once a day without touching `updated_at`.
 */
@Entity({ tableName: 'activities_calendar_feeds' })
@Index({
  name: 'activities_calendar_feeds_user_unique',
  expression:
    'create unique index "activities_calendar_feeds_user_unique" on "activities_calendar_feeds" ("tenant_id", "organization_id", "user_id") where deleted_at is null',
})
@Index({ name: 'activities_calendar_feeds_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
export class CalendarFeed extends ScopedEntityBase {
  [OptionalProps]?:
    ScopedEntityOptionalProps | 'usedCount' | 'lastUsedAt' | 'showPlace' | 'showFirstNames' | 'lastReadOn'

  @Property(calendarFeedColumns.tokenHash)
  tokenHash!: string

  @Property(calendarFeedColumns.expiresAt)
  expiresAt!: Date

  @Property(calendarFeedColumns.usedCount)
  usedCount: number = 0

  @Property(calendarFeedColumns.lastUsedAt)
  lastUsedAt?: Date | null

  /** The platform user the feed reads for (`auth` users; a scalar id). */
  @Property({ name: 'user_id', type: 'uuid' })
  userId!: string

  /** A non-empty subset of `self`, `wards` and (phase 2) `coach`. */
  @Property({ name: 'perspectives', type: 'text[]' })
  perspectives!: string[]

  @Property({ name: 'show_place', type: 'boolean', default: false })
  showPlace: boolean = false

  @Property({ name: 'show_first_names', type: 'boolean', default: false })
  showFirstNames: boolean = false

  /** The locale of the feed's own texts. */
  @Property({ name: 'locale', type: 'text' })
  locale!: string

  @Property({ name: 'last_read_on', type: 'date', nullable: true })
  lastReadOn?: string | null
}

/**
 * A participant's result at a competition session (any-discipline spec *Data Models* → `activities_competition_results`,
 * REQ-AD08, DD-AD08; #1503): an optional place (1–999) and/or an optional short value such as a time ("0:41,27", 1–40
 * characters), at least one of them. Recorded by the coach of the session for people on its roster; never ranked or
 * aggregated (brief N01). One live row per session and person (partial unique index); a cleared row is soft-deleted.
 * `occurrence_id` and `person_id` are scalar ids.
 */
@Entity({ tableName: 'activities_competition_results' })
@Check({
  name: 'activities_competition_results_place_or_value',
  expression: '"place" is not null or "value" is not null',
})
@Check({
  name: 'activities_competition_results_place_range',
  expression: '"place" is null or ("place" >= 1 and "place" <= 999)',
})
@Check({
  name: 'activities_competition_results_value_length',
  expression: '"value" is null or (char_length("value") >= 1 and char_length("value") <= 40)',
})
@Index({
  name: 'activities_competition_results_occurrence_person_unique',
  expression:
    'create unique index "activities_competition_results_occurrence_person_unique" on "activities_competition_results" ("organization_id", "occurrence_id", "person_id") where deleted_at is null',
})
@Index({ name: 'activities_competition_results_org_occurrence_idx', properties: ['organizationId', 'occurrenceId'] })
@Index({ name: 'activities_competition_results_org_person_idx', properties: ['organizationId', 'personId'] })
@Index({ name: 'activities_competition_results_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
export class CompetitionResult extends ScopedEntityBase {
  [OptionalProps]?: ScopedEntityOptionalProps | 'place' | 'value'

  @Property({ name: 'occurrence_id', type: 'uuid' })
  occurrenceId!: string

  @Property({ name: 'person_id', type: 'uuid' })
  personId!: string

  /** The place, 1–999; ties allowed; null when only a value was recorded. */
  @Property({ name: 'place', type: 'smallint', nullable: true })
  place?: number | null

  /** A short free value (a time, a distance, points), trimmed, 1–40 characters; null when only a place was recorded. */
  @Property({ name: 'value', type: 'text', nullable: true })
  value?: string | null
}

/**
 * The marker of a sent monthly coach summary (coach substitutions spec *Data Models* →
 * `activities_coach_summary_runs`, REQ-CS08, BR-CS7; phase 3, #1583): one row per club and summarised month
 * (`YYYY-MM`, unique per organization), written by the `activities:monthly-coach-summary` job after its notices went
 * out, so a second run — or the catch-up run of the next day — sends nothing. Holds no personal data; append-only.
 */
@Entity({ tableName: 'activities_coach_summary_runs' })
@Unique({ name: 'activities_coach_summary_runs_org_month_unique', properties: ['organizationId', 'month'] })
@Index({ name: 'activities_coach_summary_runs_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
export class CoachSummaryRun extends AppendOnlyEntityBase {
  [OptionalProps]?: AppendOnlyEntityOptionalProps

  /** The summarised month, `YYYY-MM`. */
  @Property({ name: 'month', type: 'text' })
  month!: string

  @Property({ name: 'sent_at', type: Date })
  sentAt!: Date
}

/**
 * The squad of a match, sparring or tournament session (match call-up spec *Data Models* → `activities_squads`,
 * DD-SQ01, DD-SQ02; phase 1, #1927): one row per session with a sent squad — absence means "no squad", which every
 * reader treats as the whole group (DD-SQ04). Who sent it last (the user, and their person in the club when they have
 * one, so the coach block can name them) and when. `occurrence_id` is a scalar id; `updated_at` is the version a
 * change sends (409 `squad_conflict` when stale).
 */
@Entity({ tableName: 'activities_squads' })
@Index({ name: 'activities_squads_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
@Index({
  name: 'activities_squads_occurrence_unique',
  expression:
    'create unique index "activities_squads_occurrence_unique" on "activities_squads" ("organization_id", "occurrence_id") where deleted_at is null',
})
export class Squad extends ScopedEntityBase {
  [OptionalProps]?: ScopedEntityOptionalProps | 'sentByPersonId'

  @Property({ name: 'occurrence_id', type: 'uuid' })
  occurrenceId!: string

  @Property({ name: 'sent_by_user_id', type: 'uuid' })
  sentByUserId!: string

  /** The sender's person in the club; null for an administrator without one. */
  @Property({ name: 'sent_by_person_id', type: 'uuid', nullable: true })
  sentByPersonId?: string | null

  @Property({ name: 'sent_at', type: Date })
  sentAt!: Date
}

/**
 * One called-up participant of a squad (match call-up spec *Data Models* → `activities_squad_members`, DD-SQ03): the
 * rows are replaced as a set by `activities.squads.set`, kept on a departure (DD-SQ11) and deleted with the person's
 * erasure and with the club. A person by id (no relation to `people`); `occurrence_id` is denormalised for the calendar.
 */
@Entity({ tableName: 'activities_squad_members' })
@Unique({ name: 'activities_squad_members_squad_person_unique', properties: ['squadId', 'personId'] })
@Index({ name: 'activities_squad_members_org_person_idx', properties: ['organizationId', 'personId'] })
@Index({ name: 'activities_squad_members_org_occurrence_idx', properties: ['organizationId', 'occurrenceId'] })
@Index({ name: 'activities_squad_members_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
export class SquadMember {
  [OptionalProps]?: 'createdAt'

  @PrimaryKey({ type: 'uuid', defaultRaw: 'gen_random_uuid()' })
  id!: string

  @Property({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string

  @Property({ name: 'organization_id', type: 'uuid' })
  organizationId!: string

  @Property({ name: 'squad_id', type: 'uuid' })
  squadId!: string

  @Property({ name: 'occurrence_id', type: 'uuid' })
  occurrenceId!: string

  @Property({ name: 'person_id', type: 'uuid' })
  personId!: string

  @Property({ name: 'created_at', type: Date, onCreate: () => new Date() })
  createdAt: Date = new Date()
}
