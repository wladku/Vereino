import { Migration } from '@mikro-orm/migrations'

// Issue #1126 (volunteer duty spec phase 1, *Data Models*; the module and its additive migrations pre-approved by the
// owner on #1074, 2026-12-02): the three `duties` tables — the club settings, the slots and the sign-ups.
export class Migration20261203152447_duties extends Migration {
  override name = 'Migration20261203152447'

  override up(): void | Promise<void> {
    this.addSql(
      `create table "duties_settings" ("id" uuid not null default gen_random_uuid(), "organization_id" uuid not null, "tenant_id" uuid not null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "deleted_at" timestamptz null, "enabled" boolean not null default false, "withdraw_cutoff_hours" smallint not null default 24, primary key ("id"));`,
    )
    this.addSql(`create index "duties_settings_tenant_org_idx" on "duties_settings" ("tenant_id", "organization_id");`)
    this.addSql(
      `alter table "duties_settings" add constraint "duties_settings_organization_unique" unique ("organization_id");`,
    )

    this.addSql(
      `create table "duties_signups" ("id" uuid not null default gen_random_uuid(), "organization_id" uuid not null, "tenant_id" uuid not null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "deleted_at" timestamptz null, "slot_id" uuid not null, "person_id" uuid not null, "section_id" uuid not null, "slot_starts_at" timestamptz not null, "slot_ends_at" timestamptz not null, "status" text not null default 'confirmed', "active" boolean not null default true, "assigned_by_person_id" uuid null, "expires_at" timestamptz null, "replaced_by_signup_id" uuid null, "decided_at" timestamptz null, "decided_by_person_id" uuid null, primary key ("id"));`,
    )
    this.addSql(
      `create index "duties_signups_org_expires_idx" on "duties_signups" ("organization_id", "expires_at") where status = 'proposed';`,
    )
    this.addSql(
      `create unique index "duties_signups_active_unique" on "duties_signups" ("organization_id", "slot_id", "person_id") where active = true and deleted_at is null;`,
    )
    this.addSql(
      `create index "duties_signups_org_section_end_idx" on "duties_signups" ("organization_id", "section_id", "slot_ends_at");`,
    )
    this.addSql(
      `create index "duties_signups_org_person_active_idx" on "duties_signups" ("organization_id", "person_id", "active");`,
    )
    this.addSql(`create index "duties_signups_org_slot_idx" on "duties_signups" ("organization_id", "slot_id");`)
    this.addSql(`create index "duties_signups_tenant_org_idx" on "duties_signups" ("tenant_id", "organization_id");`)

    this.addSql(
      `create table "duties_slots" ("id" uuid not null default gen_random_uuid(), "organization_id" uuid not null, "tenant_id" uuid not null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "deleted_at" timestamptz null, "occurrence_id" uuid not null, "activity_id" uuid not null, "group_id" uuid not null, "section_id" uuid not null, "audience" text not null, "name" text not null, "notes" text null, "starts_at" timestamptz not null, "ends_at" timestamptz not null, "session_start_at" timestamptz not null, "session_end_at" timestamptz not null, "capacity" smallint not null, "taken" smallint not null default 0, "status" text not null default 'open', "moved_at" timestamptz null, "template_id" uuid null, "last_help_request_at" timestamptz null, "created_by_person_id" uuid null, primary key ("id"));`,
    )
    this.addSql(`create index "duties_slots_org_end_idx" on "duties_slots" ("organization_id", "ends_at");`)
    this.addSql(`create index "duties_slots_org_start_idx" on "duties_slots" ("organization_id", "starts_at");`)
    this.addSql(
      `create index "duties_slots_org_section_start_idx" on "duties_slots" ("organization_id", "section_id", "starts_at");`,
    )
    this.addSql(`create index "duties_slots_org_activity_idx" on "duties_slots" ("organization_id", "activity_id");`)
    this.addSql(
      `create index "duties_slots_org_occurrence_idx" on "duties_slots" ("organization_id", "occurrence_id", "status");`,
    )
    this.addSql(`create index "duties_slots_tenant_org_idx" on "duties_slots" ("tenant_id", "organization_id");`)

    this.addSql(
      `alter table "duties_settings" add constraint "duties_settings_cutoff_check" check (withdraw_cutoff_hours between 0 and 168);`,
    )

    this.addSql(
      `alter table "duties_slots" add constraint "duties_slots_taken_check" check (taken >= 0 and taken <= capacity);`,
    )
    this.addSql(
      `alter table "duties_slots" add constraint "duties_slots_capacity_check" check (capacity between 1 and 20);`,
    )
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "duties_signups" cascade;`)
    this.addSql(`drop table if exists "duties_slots" cascade;`)
    this.addSql(`drop table if exists "duties_settings" cascade;`)
  }
}
