import { Migration } from '@mikro-orm/migrations'

// Issue #1581 (coach substitutions spec phase 1; additive migration approved by the owner as Q-CS09 on #1542,
// 2026-12-13): the coach-to-coach cover requests of a club, at most one open or accepted request per session.
export class Migration20261213230939_activities extends Migration {
  override name = 'Migration20261213230939'

  override up(): void | Promise<void> {
    this.addSql(`set local lock_timeout = '5s';`)
    this.addSql(
      `create table "activities_cover_requests" ("id" uuid not null default gen_random_uuid(), "organization_id" uuid not null, "tenant_id" uuid not null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "deleted_at" timestamptz null, "occurrence_id" uuid not null, "requested_by_person_id" uuid not null, "note" text null, "status" text not null default 'open', "accepted_by_person_id" uuid null, "accepted_at" timestamptz null, "decided_by_person_id" uuid null, "decided_at" timestamptz null, "acting_role" text null, "substitution_entry_id" uuid null, "coordinator_notified_at" timestamptz null, primary key ("id"));`,
    )
    this.addSql(
      `create unique index "activities_cover_requests_active_unique" on "activities_cover_requests" ("organization_id", "occurrence_id") where status in ('open', 'accepted');`,
    )
    this.addSql(
      `create index "activities_cover_requests_org_status_occurrence_idx" on "activities_cover_requests" ("organization_id", "status", "occurrence_id");`,
    )
    this.addSql(
      `create index "activities_cover_requests_tenant_org_idx" on "activities_cover_requests" ("tenant_id", "organization_id");`,
    )
    this.addSql(
      `alter table "activities_cover_requests" add constraint "activities_cover_requests_status" check (status in ('open', 'accepted', 'confirmed', 'withdrawn', 'declined', 'expired', 'superseded'));`,
    )
  }

  override down(): void | Promise<void> {
    this.addSql(`set local lock_timeout = '5s';`)
    this.addSql(`drop table if exists "activities_cover_requests";`)
  }
}
