import { Migration } from '@mikro-orm/migrations'

// Issue #1127 (volunteer duty spec phase 2, *Data Models* → `duties_templates`; the module and its additive migrations
// pre-approved by the owner on #1074, 2026-12-02): the sections' duty templates, one live name per section.
export class Migration20261203172440_duties extends Migration {
  override name = 'Migration20261203172440'

  override up(): void | Promise<void> {
    this.addSql(
      `create table "duties_templates" ("id" uuid not null default gen_random_uuid(), "organization_id" uuid not null, "tenant_id" uuid not null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "deleted_at" timestamptz null, "section_id" uuid not null, "name" text not null, "name_key" text not null, "items" text not null, primary key ("id"));`,
    )
    this.addSql(
      `create unique index "duties_templates_name_unique" on "duties_templates" ("organization_id", "section_id", "name_key") where deleted_at is null;`,
    )
    this.addSql(
      `create index "duties_templates_org_section_idx" on "duties_templates" ("organization_id", "section_id");`,
    )
    this.addSql(
      `create index "duties_templates_tenant_org_idx" on "duties_templates" ("tenant_id", "organization_id");`,
    )
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "duties_templates" cascade;`)
  }
}
