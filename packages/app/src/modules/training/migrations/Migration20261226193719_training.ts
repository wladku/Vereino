import { Migration } from '@mikro-orm/migrations'

// Issue #2027 (season plan and inspection pack spec phase 2, *Data Model* → `training_plan_weeks`; Ask First AF-1
// approved by the owner on #2021, 2026-12-26): the new club-tenant table of the season plan weeks, one live row per
// group and week (partial unique index on `(organization_id, group_id, week_start) where deleted_at is null`).
// Generated with `yarn db:generate` against an unreachable database (never applied to a dev or real one). Additive: a
// new table only; the previous release does not read it.

export class Migration20261226193719_training extends Migration {
  override name = 'Migration20261226193719'

  override up(): void | Promise<void> {
    this.addSql(
      `create table "training_plan_weeks" ("id" uuid not null default gen_random_uuid(), "organization_id" uuid not null, "tenant_id" uuid not null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "deleted_at" timestamptz null, "group_id" uuid not null, "week_start" date not null, "theme" text not null, "goal" text not null default '', "note" text not null default '', "outline_id" uuid null, "created_by_person_id" uuid not null, primary key ("id"));`,
    )
    this.addSql(
      `create index "training_plan_weeks_tenant_org_idx" on "training_plan_weeks" ("tenant_id", "organization_id");`,
    )
    this.addSql(
      `create index "training_plan_weeks_org_group_week_idx" on "training_plan_weeks" ("organization_id", "group_id", "week_start");`,
    )
    this.addSql(
      `create unique index "training_plan_weeks_org_group_week_unique" on "training_plan_weeks" ("organization_id", "group_id", "week_start") where deleted_at is null;`,
    )
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "training_plan_weeks" cascade;`)
  }
}
