import { Migration } from '@mikro-orm/migrations'

// Issue #1420 (absence notices spec phase 1, D-059; additive migration approved by the owner as Q-AN11 on PR #1373,
// 2026-12-10): the absence notices of a club and, on each attendance row, the notice whose "no" it holds.
export class Migration20261210180732_activities extends Migration {
  override name = 'Migration20261210180732'

  override up(): void | Promise<void> {
    this.addSql(`set local lock_timeout = '5s';`)
    this.addSql(
      `create table "activities_absence_notices" ("id" uuid not null default gen_random_uuid(), "organization_id" uuid not null, "tenant_id" uuid not null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "deleted_at" timestamptz null, "person_id" uuid not null, "reported_by_person_id" uuid null, "reported_as" text not null, "kind" text not null, "occurrence_id" uuid null, "starts_on" date not null, "ends_on" date null, "expected_return_on" date null, "category" text null, "note" text null, "status" text not null default 'active', "closed_at" timestamptz null, "closed_by_person_id" uuid null, "close_reason" text null, "last_reminded_at" timestamptz null, "category_cleared_at" timestamptz null, primary key ("id"));`,
    )
    this.addSql(
      `create index "activities_absence_notices_org_status_ends_idx" on "activities_absence_notices" ("organization_id", "status", "ends_on");`,
    )
    this.addSql(
      `create index "activities_absence_notices_org_person_status_idx" on "activities_absence_notices" ("organization_id", "person_id", "status");`,
    )
    this.addSql(
      `create index "activities_absence_notices_tenant_org_idx" on "activities_absence_notices" ("tenant_id", "organization_id");`,
    )
    this.addSql(
      `alter table "activities_absence_notices" add constraint "activities_absence_notices_status" check (status in ('active', 'ended', 'withdrawn'));`,
    )
    this.addSql(
      `alter table "activities_absence_notices" add constraint "activities_absence_notices_kind" check (kind in ('session', 'range', 'open'));`,
    )
    this.addSql(`alter table "activities_attendances" add "absence_notice_id" uuid null;`)
    this.addSql(
      `create index "activities_attendances_org_notice_idx" on "activities_attendances" ("organization_id", "absence_notice_id");`,
    )
  }

  override down(): void | Promise<void> {
    this.addSql(`set local lock_timeout = '5s';`)
    this.addSql(`drop index if exists "activities_attendances_org_notice_idx";`)
    this.addSql(`alter table "activities_attendances" drop column if exists "absence_notice_id";`)
    this.addSql(`drop table if exists "activities_absence_notices";`)
  }
}
