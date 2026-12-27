import { OptionalProps } from '@mikro-orm/core'
import { Entity, Index, PrimaryKey, Property } from '@mikro-orm/decorators/legacy'
import { ScopedEntityBase, decorateScopedEntityBase, type ScopedEntityOptionalProps } from '@vereino/db'
import type { ExerciseOrigin, OutlineLanguage, OutlineParts } from '../lib/outline'
import type { OutlineFileRef } from '../lib/files'
import type { OutlineReviewStatus } from '../lib/review'

decorateScopedEntityBase({ PrimaryKey, Property })

/**
 * A training outline in the PZPN template's minimum content (training outlines spec *Data Models* →
 * `training_outlines`, glossary *Outline*, *Series outline / session copy*; REQ-O06, REQ-O07; #683). An outline with
 * neither `activity_id` nor `occurrence_id` is a coach's own outline ("my outlines"); one with `activity_id` is the
 * series outline of a recurring activity; one with `occurrence_id` belongs to one session — a session copy of a series
 * outline or of an own outline carries `source_outline_id`. At most one live outline per session and one series outline
 * per activity (BR-O2). `author_person_id`, `section_id`, `group_id`, `activity_id` and `occurrence_id` are scalar ids
 * of `people`, `club_core`, `groups` and `activities` records. Free text is not encrypted: an outline is coaching
 * content, not personal data. The library columns (`origin_*`, `published_*`) are written from phase 4 (E24-S05).
 */
@Entity({ tableName: 'training_outlines' })
@Index({
  name: 'training_outlines_org_occurrence_unique',
  expression:
    'create unique index "training_outlines_org_occurrence_unique" on "training_outlines" ("organization_id", "occurrence_id") where deleted_at is null and occurrence_id is not null',
})
@Index({
  name: 'training_outlines_org_activity_unique',
  expression:
    'create unique index "training_outlines_org_activity_unique" on "training_outlines" ("organization_id", "activity_id") where deleted_at is null and activity_id is not null',
})
@Index({ name: 'training_outlines_org_author_idx', properties: ['organizationId', 'authorPersonId'] })
@Index({ name: 'training_outlines_org_group_idx', properties: ['organizationId', 'groupId'] })
@Index({ name: 'training_outlines_org_source_idx', properties: ['organizationId', 'sourceOutlineId'] })
@Index({ name: 'training_outlines_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
export class Outline extends ScopedEntityBase {
  [OptionalProps]?:
    | ScopedEntityOptionalProps
    | 'sectionId'
    | 'groupId'
    | 'activityId'
    | 'occurrenceId'
    | 'sourceOutlineId'
    | 'originEntryId'
    | 'originCredit'
    | 'playersCount'
    | 'publishedEntryId'
    | 'publishedVisibility'
    | 'files'
    | 'reviewStatus'
    | 'reviewedByPersonId'
    | 'reviewedAt'
    | 'reviewNote'

  @Property({ name: 'author_person_id', type: 'uuid' })
  authorPersonId!: string

  @Property({ name: 'section_id', type: 'uuid', nullable: true })
  sectionId?: string | null

  @Property({ name: 'group_id', type: 'uuid', nullable: true })
  groupId?: string | null

  @Property({ name: 'activity_id', type: 'uuid', nullable: true })
  activityId?: string | null

  @Property({ name: 'occurrence_id', type: 'uuid', nullable: true })
  occurrenceId?: string | null

  @Property({ name: 'source_outline_id', type: 'uuid', nullable: true })
  sourceOutlineId?: string | null

  @Property({ name: 'origin_entry_id', type: 'uuid', nullable: true })
  originEntryId?: string | null

  @Property({ name: 'origin_credit', type: 'json', nullable: true })
  originCredit?: Record<string, unknown> | null

  @Property({ name: 'language', type: 'text' })
  language!: OutlineLanguage

  @Property({ name: 'topic', type: 'text' })
  topic!: string

  @Property({ name: 'goal', type: 'text' })
  goal!: string

  @Property({ name: 'specific_goals', type: 'text' })
  specificGoals!: string

  @Property({ name: 'age_category', type: 'text' })
  ageCategory!: string

  @Property({ name: 'duration_minutes', type: 'int' })
  durationMinutes!: number

  @Property({ name: 'players_count', type: 'int', nullable: true })
  playersCount?: number | null

  @Property({ name: 'equipment', type: 'text' })
  equipment!: string

  @Property({ name: 'parts', type: 'json' })
  parts!: OutlineParts

  /**
   * The files of the whole outline (training outline attachments spec DD-OA01; #1732): at most 5 PDFs or photos, read
   * with `readFiles`; written only by `training.outlines.files.add|remove` and the series copy and attach.
   */
  @Property({ name: 'files', type: 'json', defaultRaw: `'[]'::jsonb` })
  files: OutlineFileRef[] = []

  @Property({ name: 'published_entry_id', type: 'uuid', nullable: true })
  publishedEntryId?: string | null

  @Property({ name: 'published_visibility', type: 'text', nullable: true })
  publishedVisibility?: string | null

  /**
   * The coordinator's review (season plan and inspection pack spec phase 3, *Outline review*, AF-1; #2028):
   * `draft|submitted|approved|returned`, informational only — it never blocks a session, attendance or the lock. A
   * content change sets it back to `draft` and keeps the last reviewer, time and note as history until the next review.
   * The library snapshot carries none of these.
   */
  @Property({ name: 'review_status', type: 'text', default: 'draft' })
  reviewStatus: OutlineReviewStatus = 'draft'

  @Property({ name: 'reviewed_by_person_id', type: 'uuid', nullable: true })
  reviewedByPersonId?: string | null

  @Property({ name: 'reviewed_at', type: Date, nullable: true })
  reviewedAt?: Date | null

  @Property({ name: 'review_note', type: 'text', nullable: true })
  reviewNote?: string | null
}

/**
 * The terms an author accepted before the first publication to the library (training outlines spec *Security* →
 * *Public content*): one row per person and terms version. The table ships with phase 2's migration (approved
 * 2026-11-24); phase 4 (E24-S05) writes it.
 */
@Entity({ tableName: 'training_authors' })
@Index({
  name: 'training_authors_org_person_terms_unique',
  expression:
    'create unique index "training_authors_org_person_terms_unique" on "training_authors" ("organization_id", "person_id", "terms_version") where deleted_at is null',
})
@Index({ name: 'training_authors_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
export class OutlineAuthor extends ScopedEntityBase {
  [OptionalProps]?: ScopedEntityOptionalProps

  @Property({ name: 'person_id', type: 'uuid' })
  personId!: string

  @Property({ name: 'terms_version', type: 'text' })
  termsVersion!: string

  @Property({ name: 'accepted_at', type: Date })
  acceptedAt!: Date
}

/**
 * A published snapshot of an outline in the library tenant (training outlines spec *Data Models* →
 * `training_library_entries`, DD-O10, DD-O11; REQ-O11; E24-S05, #685). `tenant_id` and `organization_id` are always the
 * configured library tenant's (never a club's); `source_organization_id` and `source_outline_id` name the club and the
 * outline it was published from, for the publisher's withdrawal and the club's deletion — they never leave the
 * library service. The content is an allow-list copy (no session, group or person ids); `images` are attachments of
 * the library tenant, metadata stripped. `rating_sum`, `rating_count`, `user_count` and `report_count` are aggregates
 * of the rows below, recomputed by every write that changes them.
 */
@Entity({ tableName: 'training_library_entries' })
@Index({
  name: 'training_library_entries_source_unique',
  expression:
    'create unique index "training_library_entries_source_unique" on "training_library_entries" ("tenant_id", "source_organization_id", "source_outline_id") where deleted_at is null',
})
@Index({
  name: 'training_library_entries_listing_idx',
  properties: ['tenantId', 'status', 'visibility', 'ageCategory'],
})
@Index({ name: 'training_library_entries_source_org_idx', properties: ['tenantId', 'sourceOrganizationId'] })
@Index({
  name: 'training_library_entries_discipline_idx',
  properties: ['tenantId', 'status', 'visibility', 'discipline'],
})
export class LibraryEntry extends ScopedEntityBase {
  [OptionalProps]?:
    | ScopedEntityOptionalProps
    | 'playersCount'
    | 'ratingSum'
    | 'ratingCount'
    | 'userCount'
    | 'reportCount'
    | 'discipline'

  @Property({ name: 'source_organization_id', type: 'uuid' })
  sourceOrganizationId!: string

  @Property({ name: 'source_outline_id', type: 'uuid' })
  sourceOutlineId!: string

  @Property({ name: 'visibility', type: 'text' })
  visibility!: string

  @Property({ name: 'status', type: 'text', default: 'listed' })
  status!: string

  @Property({ name: 'language', type: 'text' })
  language!: string

  @Property({ name: 'topic', type: 'text' })
  topic!: string

  @Property({ name: 'goal', type: 'text' })
  goal!: string

  @Property({ name: 'specific_goals', type: 'text' })
  specificGoals!: string

  @Property({ name: 'age_category', type: 'text' })
  ageCategory!: string

  /**
   * The discipline of the outline's section at publish time (exercise library spec phase 2, `training_library_entries`,
   * Q-EX10; #1723): filters the exercises of listed outlines by discipline. Rows published before it are corrected by
   * the shell-only `training library-disciplines`.
   */
  @Property({ name: 'discipline', type: 'text', default: 'football' })
  discipline: string = 'football'

  @Property({ name: 'duration_minutes', type: 'int' })
  durationMinutes!: number

  @Property({ name: 'players_count', type: 'int', nullable: true })
  playersCount?: number | null

  @Property({ name: 'equipment', type: 'text' })
  equipment!: string

  @Property({ name: 'parts', type: 'json' })
  parts!: Record<string, unknown>

  @Property({ name: 'images', type: 'json' })
  images!: string[]

  @Property({ name: 'credit', type: 'json' })
  credit!: Record<string, unknown>

  @Property({ name: 'licence', type: 'text' })
  licence!: string

  @Property({ name: 'rating_sum', type: 'int', default: 0 })
  ratingSum: number = 0

  @Property({ name: 'rating_count', type: 'int', default: 0 })
  ratingCount: number = 0

  @Property({ name: 'user_count', type: 'int', default: 0 })
  userCount: number = 0

  @Property({ name: 'report_count', type: 'int', default: 0 })
  reportCount: number = 0

  @Property({ name: 'published_at', type: Date })
  publishedAt!: Date
}

/**
 * One rating of an entry (BR-O6, DD-O12): 1–5 stars by one rater key, changeable, only after a use by the same key.
 * `rater_key` is `HMAC(secret, club organization id ‖ person id)` of version `rater_key_version`; the club's
 * organization id counts clubs and finds a leaving club's rows.
 */
@Entity({ tableName: 'training_library_ratings' })
@Index({
  name: 'training_library_ratings_subject_entry_rater_unique',
  expression:
    'create unique index "training_library_ratings_subject_entry_rater_unique" on "training_library_ratings" ("subject", "entry_id", "rater_key")',
})
@Index({ name: 'training_library_ratings_rater_org_idx', properties: ['tenantId', 'raterOrganizationId'] })
@Index({ name: 'training_library_ratings_rater_key_idx', properties: ['tenantId', 'raterKey'] })
export class LibraryRating extends ScopedEntityBase {
  [OptionalProps]?: ScopedEntityOptionalProps | 'subject'

  /** What `entry_id` names (exercise library spec DD-EX06, Q-EX11; #1690): an `outline` entry or a shared `exercise`. */
  @Property({ name: 'subject', type: 'text', default: 'outline' })
  subject: string = 'outline'

  @Property({ name: 'entry_id', type: 'uuid' })
  entryId!: string

  @Property({ name: 'rater_key', type: 'text' })
  raterKey!: string

  @Property({ name: 'rater_key_version', type: 'int' })
  raterKeyVersion!: number

  @Property({ name: 'rater_organization_id', type: 'uuid' })
  raterOrganizationId!: string

  @Property({ name: 'stars', type: 'int' })
  stars!: number
}

/**
 * The uses of an entry by one coach (glossary *Use*, DD-O12): a session closed whose outline came from the entry,
 * counted per rater key (`occurrence_count` sessions). A use lets the coach rate the entry.
 */
@Entity({ tableName: 'training_library_uses' })
@Index({
  name: 'training_library_uses_subject_entry_rater_unique',
  expression:
    'create unique index "training_library_uses_subject_entry_rater_unique" on "training_library_uses" ("subject", "entry_id", "rater_key")',
})
@Index({ name: 'training_library_uses_rater_org_idx', properties: ['tenantId', 'raterOrganizationId'] })
@Index({ name: 'training_library_uses_rater_key_idx', properties: ['tenantId', 'raterKey'] })
export class LibraryUse extends ScopedEntityBase {
  [OptionalProps]?: ScopedEntityOptionalProps | 'subject'

  /** What `entry_id` names (DD-EX06): an `outline` entry or a shared `exercise`. */
  @Property({ name: 'subject', type: 'text', default: 'outline' })
  subject: string = 'outline'

  @Property({ name: 'entry_id', type: 'uuid' })
  entryId!: string

  @Property({ name: 'rater_key', type: 'text' })
  raterKey!: string

  @Property({ name: 'rater_key_version', type: 'int' })
  raterKeyVersion!: number

  @Property({ name: 'rater_organization_id', type: 'uuid' })
  raterOrganizationId!: string

  @Property({ name: 'occurrence_count', type: 'int', default: 1 })
  occurrenceCount: number = 1
}

/**
 * An abuse report of an entry (REQ-O15, DD-O14): one per rater key, from a club (`rater_organization_id`) or from the
 * public page (a hashed client address as the key, no club). Reports from three clubs hide the entry.
 */
@Entity({ tableName: 'training_library_reports' })
@Index({
  name: 'training_library_reports_subject_entry_rater_unique',
  expression:
    'create unique index "training_library_reports_subject_entry_rater_unique" on "training_library_reports" ("subject", "entry_id", "rater_key")',
})
@Index({ name: 'training_library_reports_rater_org_idx', properties: ['tenantId', 'raterOrganizationId'] })
@Index({ name: 'training_library_reports_rater_key_idx', properties: ['tenantId', 'raterKey'] })
export class LibraryReport extends ScopedEntityBase {
  [OptionalProps]?: ScopedEntityOptionalProps | 'raterOrganizationId' | 'note' | 'subject'

  /** What `entry_id` names (DD-EX06): an `outline` entry or a shared `exercise`. */
  @Property({ name: 'subject', type: 'text', default: 'outline' })
  subject: string = 'outline'

  @Property({ name: 'entry_id', type: 'uuid' })
  entryId!: string

  @Property({ name: 'rater_key', type: 'text' })
  raterKey!: string

  @Property({ name: 'rater_key_version', type: 'int' })
  raterKeyVersion!: number

  @Property({ name: 'rater_organization_id', type: 'uuid', nullable: true })
  raterOrganizationId?: string | null

  @Property({ name: 'reason', type: 'text' })
  reason!: string

  @Property({ name: 'note', type: 'text', nullable: true })
  note?: string | null
}

/**
 * An own or club exercise of the exercise library (exercise library spec *Data Models* → `training_exercises`, DD-EX01,
 * DD-EX07, DD-EX09; REQ-EX01; D-069; #1690): `visibility` `own` (its author, and the club administrator) or `club`
 * (every coach of the club reads it; its author, a coordinator of its section and the administrator change it). The
 * fields are an outline exercise's (`OUTLINE_LIMITS`) plus the tags; `image` is `{ attachmentId }` of a file owned by
 * this row (`training:exercise`), never shared with an outline (saving and loading copy the bytes, DD-EX10). `origin`
 * keeps the credit of the exercise it was saved from. Edited in place (`updated_at` is the lock token); soft delete.
 * `author_person_id` and `section_id` are scalar ids of `people` and `club_core`. Coaching content, not encrypted.
 * The `published_*` columns name the shared copy in the library tenant (phase 3, sharing; `training_library_exercises`).
 */
@Entity({ tableName: 'training_exercises' })
@Index({ name: 'training_exercises_org_author_idx', properties: ['organizationId', 'authorPersonId'] })
@Index({ name: 'training_exercises_org_visibility_idx', properties: ['organizationId', 'visibility'] })
@Index({ name: 'training_exercises_org_discipline_idx', properties: ['organizationId', 'discipline'] })
@Index({ name: 'training_exercises_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
export class Exercise extends ScopedEntityBase {
  [OptionalProps]?:
    | ScopedEntityOptionalProps
    | 'sectionId'
    | 'image'
    | 'playersMin'
    | 'playersMax'
    | 'origin'
    | 'publishedExerciseId'
    | 'publishedVisibility'
    | 'publishedVersion'

  @Property({ name: 'author_person_id', type: 'uuid' })
  authorPersonId!: string

  @Property({ name: 'visibility', type: 'text' })
  visibility!: string

  @Property({ name: 'section_id', type: 'uuid', nullable: true })
  sectionId?: string | null

  @Property({ name: 'discipline', type: 'text' })
  discipline!: string

  @Property({ name: 'language', type: 'text' })
  language!: OutlineLanguage

  @Property({ name: 'name', type: 'text' })
  name!: string

  @Property({ name: 'minutes', type: 'int' })
  minutes!: number

  @Property({ name: 'organisation', type: 'text' })
  organisation!: string

  @Property({ name: 'coaching_points', type: 'text' })
  coachingPoints!: string

  @Property({ name: 'image', type: 'json', nullable: true })
  image?: { attachmentId: string } | null

  @Property({ name: 'parts', type: 'text[]' })
  parts!: string[]

  @Property({ name: 'age_categories', type: 'text[]' })
  ageCategories!: string[]

  @Property({ name: 'topics', type: 'text[]' })
  topics!: string[]

  @Property({ name: 'equipment', type: 'text[]' })
  equipment!: string[]

  @Property({ name: 'players_min', type: 'int', nullable: true })
  playersMin?: number | null

  @Property({ name: 'players_max', type: 'int', nullable: true })
  playersMax?: number | null

  @Property({ name: 'origin', type: 'json', nullable: true })
  origin?: ExerciseOrigin | null

  @Property({ name: 'published_exercise_id', type: 'uuid', nullable: true })
  publishedExerciseId?: string | null

  @Property({ name: 'published_visibility', type: 'text', nullable: true })
  publishedVisibility?: string | null

  @Property({ name: 'published_version', type: 'int', nullable: true })
  publishedVersion?: number | null
}

/**
 * A shared or starter exercise in the library tenant (exercise library spec *Data Models* → `training_library_exercises`,
 * DD-EX02, DD-EX06, DD-EX09, DD-EX11; REQ-EX05, REQ-EX06; phase 3, #1690). `tenant_id` and `organization_id` are always
 * the configured library tenant's; `kind` is `shared` (published from a club's own or club exercise: `source_*` name
 * that club and row, which never leave `trainingLibrary`) or `starter` (Vereino's starter base, phase 4: no source club,
 * keyed by `starter_key` and `language`). The content is an allow-list copy: the exercise's fields, the tags with the
 * club's own age categories dropped (DD-EX08), and `image` (`{ attachmentId }` of a library-tenant file owned by this
 * row, metadata stripped; null for starter rows). `version` rises with each re-publication; ratings, uses and reports
 * are rows of the three library tables with `subject = 'exercise'`, and the four counters their aggregates.
 */
@Entity({ tableName: 'training_library_exercises' })
@Index({
  name: 'training_library_exercises_source_unique',
  expression:
    'create unique index "training_library_exercises_source_unique" on "training_library_exercises" ("tenant_id", "source_organization_id", "source_exercise_id") where deleted_at is null and source_exercise_id is not null',
})
@Index({
  name: 'training_library_exercises_starter_unique',
  expression:
    'create unique index "training_library_exercises_starter_unique" on "training_library_exercises" ("tenant_id", "starter_key", "language") where starter_key is not null',
})
@Index({
  name: 'training_library_exercises_listing_idx',
  properties: ['tenantId', 'status', 'visibility', 'discipline'],
})
@Index({ name: 'training_library_exercises_source_org_idx', properties: ['tenantId', 'sourceOrganizationId'] })
@Index({
  name: 'training_library_exercises_topics_gin',
  expression:
    'create index "training_library_exercises_topics_gin" on "training_library_exercises" using gin ("topics")',
})
@Index({
  name: 'training_library_exercises_age_categories_gin',
  expression:
    'create index "training_library_exercises_age_categories_gin" on "training_library_exercises" using gin ("age_categories")',
})
export class SharedExercise extends ScopedEntityBase {
  [OptionalProps]?:
    | ScopedEntityOptionalProps
    | 'sourceOrganizationId'
    | 'sourceExerciseId'
    | 'starterKey'
    | 'image'
    | 'playersMin'
    | 'playersMax'
    | 'version'
    | 'ratingSum'
    | 'ratingCount'
    | 'userCount'
    | 'reportCount'

  @Property({ name: 'kind', type: 'text' })
  kind!: string

  @Property({ name: 'source_organization_id', type: 'uuid', nullable: true })
  sourceOrganizationId?: string | null

  @Property({ name: 'source_exercise_id', type: 'uuid', nullable: true })
  sourceExerciseId?: string | null

  @Property({ name: 'starter_key', type: 'text', nullable: true })
  starterKey?: string | null

  @Property({ name: 'visibility', type: 'text' })
  visibility!: string

  @Property({ name: 'status', type: 'text', default: 'listed' })
  status!: string

  @Property({ name: 'discipline', type: 'text' })
  discipline!: string

  @Property({ name: 'language', type: 'text' })
  language!: string

  @Property({ name: 'name', type: 'text' })
  name!: string

  @Property({ name: 'minutes', type: 'int' })
  minutes!: number

  @Property({ name: 'organisation', type: 'text' })
  organisation!: string

  @Property({ name: 'coaching_points', type: 'text' })
  coachingPoints!: string

  @Property({ name: 'image', type: 'json', nullable: true })
  image?: { attachmentId: string } | null

  @Property({ name: 'parts', type: 'text[]' })
  parts!: string[]

  @Property({ name: 'age_categories', type: 'text[]' })
  ageCategories!: string[]

  @Property({ name: 'topics', type: 'text[]' })
  topics!: string[]

  @Property({ name: 'equipment', type: 'text[]' })
  equipment!: string[]

  @Property({ name: 'players_min', type: 'int', nullable: true })
  playersMin?: number | null

  @Property({ name: 'players_max', type: 'int', nullable: true })
  playersMax?: number | null

  @Property({ name: 'credit', type: 'json' })
  credit!: Record<string, unknown>

  @Property({ name: 'licence', type: 'text' })
  licence!: string

  @Property({ name: 'version', type: 'int', default: 1 })
  version: number = 1

  @Property({ name: 'rating_sum', type: 'int', default: 0 })
  ratingSum: number = 0

  @Property({ name: 'rating_count', type: 'int', default: 0 })
  ratingCount: number = 0

  @Property({ name: 'user_count', type: 'int', default: 0 })
  userCount: number = 0

  @Property({ name: 'report_count', type: 'int', default: 0 })
  reportCount: number = 0

  @Property({ name: 'published_at', type: Date })
  publishedAt!: Date
}

/**
 * One week of a team group's season plan (season plan and inspection pack spec *Data Model* → `training_plan_weeks`,
 * *Season plan week*, design choices 1 and 7, AF-1; #2027): a theme (3–200), a goal and a note (each up to 1000,
 * default `''`) and an optional link to one outline of the group (an own outline of it, its series outline or a
 * session copy). `week_start` is the Monday of the week in the club's time zone; at most one live row per group and
 * week. `group_id`, `outline_id` and `created_by_person_id` are scalar ids of `groups`, `training` and `people`
 * records. The season is derived from the group, never stored: a group that changes season keeps its rows by date.
 * Coaching content, not personal data, so not encrypted. Edited in place (`updated_at` is the lock token); soft delete.
 */
@Entity({ tableName: 'training_plan_weeks' })
@Index({
  name: 'training_plan_weeks_org_group_week_unique',
  expression:
    'create unique index "training_plan_weeks_org_group_week_unique" on "training_plan_weeks" ("organization_id", "group_id", "week_start") where deleted_at is null',
})
@Index({ name: 'training_plan_weeks_org_group_week_idx', properties: ['organizationId', 'groupId', 'weekStart'] })
@Index({ name: 'training_plan_weeks_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
export class PlanWeek extends ScopedEntityBase {
  [OptionalProps]?: ScopedEntityOptionalProps | 'goal' | 'note' | 'outlineId'

  @Property({ name: 'group_id', type: 'uuid' })
  groupId!: string

  @Property({ name: 'week_start', type: 'date' })
  weekStart!: string

  @Property({ name: 'theme', type: 'text' })
  theme!: string

  @Property({ name: 'goal', type: 'text', default: '' })
  goal: string = ''

  @Property({ name: 'note', type: 'text', default: '' })
  note: string = ''

  @Property({ name: 'outline_id', type: 'uuid', nullable: true })
  outlineId?: string | null

  @Property({ name: 'created_by_person_id', type: 'uuid' })
  createdByPersonId!: string
}
