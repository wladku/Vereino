import { Migration } from '@mikro-orm/migrations'

// Issue #1697 (participation declarations spec phase 1, *Data Models*; the module and its additive migrations approved
// by the owner on #1650, 2026-12-17, Q-PD15): the club documents, their append-only versions and confirmations.

export class Migration20261217073748_club_documents extends Migration {
  override name = 'Migration20261217073748'

  override up(): void | Promise<void> {
    this.addSql(
      `create table "club_documents_documents" ("id" uuid not null default gen_random_uuid(), "organization_id" uuid not null, "tenant_id" uuid not null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "deleted_at" timestamptz null, "kind" varchar(24) not null, "title" text not null, "scope_kind" varchar(16) not null, "section_id" uuid null, "group_id" uuid null, "valid_from" date null, "valid_until" date null, "status" varchar(16) not null default 'draft', "current_version_id" uuid null, "draft_body" text null, primary key ("id"));`,
    )
    this.addSql(
      `create index "club_documents_documents_org_scope_idx" on "club_documents_documents" ("organization_id", "scope_kind", "section_id", "group_id");`,
    )
    this.addSql(
      `create index "club_documents_documents_org_status_idx" on "club_documents_documents" ("organization_id", "status");`,
    )
    this.addSql(
      `create index "club_documents_documents_tenant_org_idx" on "club_documents_documents" ("tenant_id", "organization_id");`,
    )

    this.addSql(
      `create table "club_documents_confirmations" ("id" uuid not null default gen_random_uuid(), "organization_id" uuid not null, "tenant_id" uuid not null, "created_at" timestamptz not null, "document_id" uuid not null, "version_id" uuid not null, "version_number" int not null, "body_sha256" char(64) not null, "subject_person_id" uuid not null, "by_person_id" uuid null, "recorded_by_person_id" uuid not null, "by_role" varchar(16) null, "guardianship_id" uuid null, "channel" varchar(16) not null, "confirmed_at" timestamptz not null, "recorded_at" timestamptz not null, "locale" varchar(8) not null, "note" text null, primary key ("id"));`,
    )
    this.addSql(
      `create unique index "club_documents_confirmations_once_unique" on "club_documents_confirmations" ("organization_id", "version_id", "subject_person_id", "by_person_id", "channel") nulls not distinct;`,
    )
    this.addSql(
      `create index "club_documents_confirmations_subject_idx" on "club_documents_confirmations" ("organization_id", "subject_person_id");`,
    )
    this.addSql(
      `create index "club_documents_confirmations_status_idx" on "club_documents_confirmations" ("organization_id", "document_id", "subject_person_id", "version_number");`,
    )
    this.addSql(
      `create index "club_documents_confirmations_tenant_org_idx" on "club_documents_confirmations" ("tenant_id", "organization_id");`,
    )

    this.addSql(
      `create table "club_documents_versions" ("id" uuid not null default gen_random_uuid(), "organization_id" uuid not null, "tenant_id" uuid not null, "created_at" timestamptz not null, "document_id" uuid not null, "number" int not null, "title" text not null, "body" text not null, "body_sha256" char(64) not null, "asks_again" boolean not null, "change_reason" text null, "published_at" timestamptz not null, "published_by_person_id" uuid null, primary key ("id"));`,
    )
    this.addSql(`create index "club_documents_versions_document_idx" on "club_documents_versions" ("document_id");`)
    this.addSql(
      `create index "club_documents_versions_tenant_org_idx" on "club_documents_versions" ("tenant_id", "organization_id");`,
    )
    this.addSql(
      `alter table "club_documents_versions" add constraint "club_documents_versions_number_unique" unique ("organization_id", "document_id", "number");`,
    )

    this.addSql(
      `alter table "club_documents_documents" add constraint "club_documents_documents_dates_check" check (valid_from is null or valid_until is null or valid_until >= valid_from);`,
    )
    this.addSql(
      `alter table "club_documents_documents" add constraint "club_documents_documents_scope_check" check ((scope_kind = 'club' and section_id is null and group_id is null) or (scope_kind = 'section' and section_id is not null and group_id is null) or (scope_kind = 'group' and group_id is not null and section_id is null));`,
    )
    this.addSql(
      `alter table "club_documents_documents" add constraint "club_documents_documents_status_check" check (status in ('draft', 'published', 'archived'));`,
    )
    this.addSql(
      `alter table "club_documents_documents" add constraint "club_documents_documents_kind_check" check (kind in ('membership', 'rules', 'term_participation', 'other'));`,
    )

    this.addSql(
      `alter table "club_documents_confirmations" add constraint "club_documents_confirmations_role_check" check ((by_person_id is null and by_role is null) or (by_person_id is not null and by_role in ('guardian', 'self')));`,
    )
    this.addSql(
      `alter table "club_documents_confirmations" add constraint "club_documents_confirmations_channel_check" check (channel in ('app', 'signup', 'paper'));`,
    )

    this.addSql(
      `alter table "club_documents_versions" add constraint "club_documents_versions_number_check" check (number >= 1);`,
    )
  }
}
