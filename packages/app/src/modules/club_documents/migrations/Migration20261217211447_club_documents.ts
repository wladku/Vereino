import { Migration } from '@mikro-orm/migrations'

// Issue #1699 (participation declarations spec phase 3, *Data Models* → `club_documents_signup_answers`; the second
// additive migration approved by the owner on #1650, 2026-12-17, Q-PD15): the documents confirmed in the sign-up form.

export class Migration20261217211447_club_documents extends Migration {
  override name = 'Migration20261217211447'

  override up(): void | Promise<void> {
    this.addSql(
      `create table "club_documents_signup_answers" ("id" uuid not null default gen_random_uuid(), "organization_id" uuid not null, "tenant_id" uuid not null, "created_at" timestamptz not null, "application_id" uuid not null, "document_id" uuid not null, "version_id" uuid not null, "body_sha256" char(64) not null, "answered_at" timestamptz not null, primary key ("id"));`,
    )
    this.addSql(
      `create index "club_documents_signup_answers_application_idx" on "club_documents_signup_answers" ("application_id");`,
    )
    this.addSql(
      `create index "club_documents_signup_answers_tenant_org_idx" on "club_documents_signup_answers" ("tenant_id", "organization_id");`,
    )
    this.addSql(
      `alter table "club_documents_signup_answers" add constraint "club_documents_signup_answers_once_unique" unique ("organization_id", "application_id", "version_id");`,
    )
  }
}
