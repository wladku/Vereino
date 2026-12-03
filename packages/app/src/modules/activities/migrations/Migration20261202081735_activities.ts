import { Migration } from '@mikro-orm/migrations'

// Issue #1021 (SZSP copy view spec phase 2, REQ-SZ05, DD-SZ05; additive migration approved by the owner on #1021,
// 2026-12-02, and Q-SZ08 on #1017): the club's SZSP event type and subtype dictionary, and the type and subtype codes
// on series and sessions (null = inherit).
export class Migration20261202081735_activities extends Migration {
  override name = 'Migration20261202081735'

  override up(): void | Promise<void> {
    this.addSql(`set local lock_timeout = '5s';`)
    this.addSql(
      `create table "activities_szsp_event_types" ("id" uuid not null default gen_random_uuid(), "organization_id" uuid not null, "tenant_id" uuid not null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "deleted_at" timestamptz null, "code" text not null, "label" text not null, "parent_code" text null, "billable" boolean not null default false, "kind" text not null, "topic" text null, "is_active" boolean not null default true, "position" int not null default 0, primary key ("id"));`,
    )
    this.addSql(
      `create index "activities_szsp_event_types_tenant_org_idx" on "activities_szsp_event_types" ("tenant_id", "organization_id");`,
    )
    this.addSql(
      `create unique index "activities_szsp_event_types_code_unique" on "activities_szsp_event_types" ("organization_id", "code") where deleted_at is null;`,
    )
    this.addSql(
      `alter table "activities_szsp_event_types" add constraint "activities_szsp_event_types_kind" check (kind in ('training', 'match'));`,
    )
    this.addSql(
      `alter table "activities_activities" add "szsp_event_type" text null, add "szsp_event_subtype" text null;`,
    )
    this.addSql(
      `alter table "activities_occurrences" add "szsp_event_type" text null, add "szsp_event_subtype" text null;`,
    )
  }

  override down(): void | Promise<void> {
    this.addSql(`set local lock_timeout = '5s';`)
    this.addSql(
      `alter table "activities_occurrences" drop column if exists "szsp_event_type", drop column if exists "szsp_event_subtype";`,
    )
    this.addSql(
      `alter table "activities_activities" drop column if exists "szsp_event_type", drop column if exists "szsp_event_subtype";`,
    )
    this.addSql(`drop table if exists "activities_szsp_event_types";`)
  }
}
