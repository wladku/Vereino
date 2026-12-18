import { OptionalProps } from '@mikro-orm/core'
import { Check, Entity, Index, PrimaryKey, Property, Unique } from '@mikro-orm/decorators/legacy'
import {
  AppendOnlyEntityBase,
  ScopedEntityBase,
  decorateAppendOnlyEntityBase,
  decorateScopedEntityBase,
  type AppendOnlyEntityOptionalProps,
  type ScopedEntityOptionalProps,
} from '@vereino/db'
import type { DocumentKind, DocumentStatus, ScopeKind } from '../lib/documents'

decorateScopedEntityBase({ PrimaryKey, Property })
decorateAppendOnlyEntityBase({ PrimaryKey, Property })

/**
 * A club document (participation declarations spec *Data Models* → `club_documents_documents`, DD-PD01; #1697): what
 * the club asks people to confirm and where — its kind, title, scope (the club, one section or one group; scalar ids
 * of `club_core` and `groups`, no relation), optional term dates, status and current version. `draft_body` is the next
 * version's text, edited here and frozen into a version on publish. Kind and scope are fixed after the first publish.
 * A document with confirmations is never deleted, only archived. `updated_at` is the optimistic-lock version.
 */
@Entity({ tableName: 'club_documents_documents' })
@Check({
  name: 'club_documents_documents_kind_check',
  expression: "kind in ('membership', 'rules', 'term_participation', 'other')",
})
@Check({ name: 'club_documents_documents_status_check', expression: "status in ('draft', 'published', 'archived')" })
@Check({
  name: 'club_documents_documents_scope_check',
  expression:
    "(scope_kind = 'club' and section_id is null and group_id is null) or (scope_kind = 'section' and section_id is not null and group_id is null) or (scope_kind = 'group' and group_id is not null and section_id is null)",
})
@Check({
  name: 'club_documents_documents_dates_check',
  expression: 'valid_from is null or valid_until is null or valid_until >= valid_from',
})
@Index({ name: 'club_documents_documents_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
@Index({ name: 'club_documents_documents_org_status_idx', properties: ['organizationId', 'status'] })
@Index({
  name: 'club_documents_documents_org_scope_idx',
  properties: ['organizationId', 'scopeKind', 'sectionId', 'groupId'],
})
export class ClubDocument extends ScopedEntityBase {
  [OptionalProps]?:
    | ScopedEntityOptionalProps
    | 'status'
    | 'sectionId'
    | 'groupId'
    | 'validFrom'
    | 'validUntil'
    | 'currentVersionId'
    | 'draftBody'

  @Property({ name: 'kind', type: 'string', length: 24 })
  kind!: DocumentKind

  @Property({ name: 'title', type: 'text' })
  title!: string

  @Property({ name: 'scope_kind', type: 'string', length: 16 })
  scopeKind!: ScopeKind

  @Property({ name: 'section_id', type: 'uuid', nullable: true })
  sectionId?: string | null

  @Property({ name: 'group_id', type: 'uuid', nullable: true })
  groupId?: string | null

  /** `YYYY-MM-DD`, shown to members; does not delay asking. */
  @Property({ name: 'valid_from', type: 'date', nullable: true })
  validFrom?: string | null

  /** `YYYY-MM-DD`; after it the document asks nobody. */
  @Property({ name: 'valid_until', type: 'date', nullable: true })
  validUntil?: string | null

  @Property({ name: 'status', type: 'string', length: 16, default: 'draft' })
  status: DocumentStatus = 'draft'

  @Property({ name: 'current_version_id', type: 'uuid', nullable: true })
  currentVersionId?: string | null

  /** The next version's text (≤ 20 000 characters), cleared on publish. Club text, not personal data. */
  @Property({ name: 'draft_body', type: 'text', nullable: true })
  draftBody?: string | null
}

/**
 * A published version of a document (`club_documents_versions`, append-only; DD-PD04): the number (1, 2, … per
 * document, taken under the document's row lock), the title at publish, the exact body and its SHA-256, whether it asks
 * again (version 1 always does) and the reason of a correction. Never changed after insert.
 */
@Entity({ tableName: 'club_documents_versions' })
@Unique({ name: 'club_documents_versions_number_unique', properties: ['organizationId', 'documentId', 'number'] })
@Check({ name: 'club_documents_versions_number_check', expression: 'number >= 1' })
@Index({ name: 'club_documents_versions_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
@Index({ name: 'club_documents_versions_document_idx', properties: ['documentId'] })
export class ClubDocumentVersion extends AppendOnlyEntityBase {
  [OptionalProps]?: AppendOnlyEntityOptionalProps | 'changeReason' | 'publishedByPersonId'

  @Property({ name: 'document_id', type: 'uuid' })
  documentId!: string

  @Property({ name: 'number', type: 'integer' })
  number!: number

  @Property({ name: 'title', type: 'text' })
  title!: string

  @Property({ name: 'body', type: 'text' })
  body!: string

  @Property({ name: 'body_sha256', type: 'string', length: 64, columnType: 'char(64)' })
  bodySha256!: string

  @Property({ name: 'asks_again', type: 'boolean' })
  asksAgain!: boolean

  @Property({ name: 'change_reason', type: 'text', nullable: true })
  changeReason?: string | null

  @Property({ name: 'published_at', type: Date })
  publishedAt!: Date

  /** The administrator's person; null for an account linked to no person. */
  @Property({ name: 'published_by_person_id', type: 'uuid', nullable: true })
  publishedByPersonId?: string | null
}

/**
 * One confirmation (`club_documents_confirmations`, append-only; REQ-PD04): the version (with its number and hash
 * copied for the status query and the proof), the subject, whose confirmation it is (`by_person_id`: the guardian or
 * the adult; null only for a paper naming nobody known, phase 2), who entered it, the role, the guardianship (null
 * when not resolved), the channel, when it was confirmed and recorded, and the locale. Idempotent per (version,
 * subject, confirmer, channel). Only the subject's erasure and club deletion remove rows (`nativeDelete`). `note`
 * (paper only, phase 2) is encrypted.
 */
@Entity({ tableName: 'club_documents_confirmations' })
@Check({ name: 'club_documents_confirmations_channel_check', expression: "channel in ('app', 'signup', 'paper')" })
@Check({
  name: 'club_documents_confirmations_role_check',
  expression:
    "(by_person_id is null and by_role is null) or (by_person_id is not null and by_role in ('guardian', 'self'))",
})
@Index({ name: 'club_documents_confirmations_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
@Index({
  name: 'club_documents_confirmations_status_idx',
  properties: ['organizationId', 'documentId', 'subjectPersonId', 'versionNumber'],
})
@Index({ name: 'club_documents_confirmations_subject_idx', properties: ['organizationId', 'subjectPersonId'] })
@Index({
  name: 'club_documents_confirmations_once_unique',
  expression:
    'create unique index "club_documents_confirmations_once_unique" on "club_documents_confirmations" ("organization_id", "version_id", "subject_person_id", "by_person_id", "channel") nulls not distinct',
})
export class ClubDocumentConfirmation extends AppendOnlyEntityBase {
  [OptionalProps]?: AppendOnlyEntityOptionalProps | 'byPersonId' | 'byRole' | 'guardianshipId' | 'note'

  @Property({ name: 'document_id', type: 'uuid' })
  documentId!: string

  @Property({ name: 'version_id', type: 'uuid' })
  versionId!: string

  @Property({ name: 'version_number', type: 'integer' })
  versionNumber!: number

  @Property({ name: 'body_sha256', type: 'string', length: 64, columnType: 'char(64)' })
  bodySha256!: string

  @Property({ name: 'subject_person_id', type: 'uuid' })
  subjectPersonId!: string

  @Property({ name: 'by_person_id', type: 'uuid', nullable: true })
  byPersonId?: string | null

  @Property({ name: 'recorded_by_person_id', type: 'uuid' })
  recordedByPersonId!: string

  /** `guardian` or `self`; null when `by_person_id` is null. */
  @Property({ name: 'by_role', type: 'string', length: 16, nullable: true })
  byRole?: string | null

  @Property({ name: 'guardianship_id', type: 'uuid', nullable: true })
  guardianshipId?: string | null

  /** `app`, `signup` or `paper`. */
  @Property({ name: 'channel', type: 'string', length: 16 })
  channel!: string

  @Property({ name: 'confirmed_at', type: Date })
  confirmedAt!: Date

  @Property({ name: 'recorded_at', type: Date })
  recordedAt!: Date

  @Property({ name: 'locale', type: 'string', length: 8 })
  locale!: string

  /** Paper only (phase 2), ≤ 200 characters, encrypted (`encryption.ts`). */
  @Property({ name: 'note', type: 'text', nullable: true })
  note?: string | null
}

/**
 * A document confirmed in the D-041 sign-up form (`club_documents_signup_answers`, append-only; participation
 * declarations spec *Data Models*, REQ-PD11, phase 3; #1699): the application (a scalar id of `enrolment`, no
 * relation), the document and the exact version shown in the form with its hash, and the submit time. Written by the
 * `enrolment.questions.club_documents` contributor's `store`; read by `accepted`, which records the confirmations with
 * channel `signup`; deleted by `clear` (the application anonymised or deleted) and by club deletion (`nativeDelete`).
 */
@Entity({ tableName: 'club_documents_signup_answers' })
@Unique({
  name: 'club_documents_signup_answers_once_unique',
  properties: ['organizationId', 'applicationId', 'versionId'],
})
@Index({ name: 'club_documents_signup_answers_tenant_org_idx', properties: ['tenantId', 'organizationId'] })
@Index({ name: 'club_documents_signup_answers_application_idx', properties: ['applicationId'] })
export class ClubDocumentSignupAnswer extends AppendOnlyEntityBase {
  [OptionalProps]?: AppendOnlyEntityOptionalProps

  @Property({ name: 'application_id', type: 'uuid' })
  applicationId!: string

  @Property({ name: 'document_id', type: 'uuid' })
  documentId!: string

  @Property({ name: 'version_id', type: 'uuid' })
  versionId!: string

  @Property({ name: 'body_sha256', type: 'string', length: 64, columnType: 'char(64)' })
  bodySha256!: string

  @Property({ name: 'answered_at', type: Date })
  answeredAt!: Date
}
