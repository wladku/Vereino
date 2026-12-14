import { Migration } from '@mikro-orm/migrations'

// Coach substitutions spec phase 3 (#1583, Q-CS09 approved 2026-12-13 on #1542): the marker table of the monthly
// coach summary. Additive; no personal data.
export class Migration20261213231650_activities extends Migration {
  override name = 'Migration20261213231650'

  override up(): void | Promise<void> {
    this.addSql(
      `create table "activities_coach_summary_runs" ("id" uuid not null default gen_random_uuid(), "organization_id" uuid not null, "tenant_id" uuid not null, "created_at" timestamptz not null, "month" text not null, "sent_at" timestamptz not null, primary key ("id"));`,
    )
    this.addSql(
      `create index "activities_coach_summary_runs_tenant_org_idx" on "activities_coach_summary_runs" ("tenant_id", "organization_id");`,
    )
    this.addSql(
      `alter table "activities_coach_summary_runs" add constraint "activities_coach_summary_runs_org_month_unique" unique ("organization_id", "month");`,
    )
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "activities_coach_summary_runs";`)
  }
}
