import { Migration } from '@mikro-orm/migrations'

export class Migration20261210083046_pilot_register extends Migration {
  override name = 'Migration20261210083046'

  override up(): void | Promise<void> {
    this.addSql(
      `create table "pilot_register_usage_days" ("id" uuid not null default gen_random_uuid(), "organization_id" uuid not null, "tenant_id" uuid not null, "created_at" timestamptz not null, "pilot_id" uuid not null, "day" date not null, "metric" text not null, "value" int not null, primary key ("id"));`,
    )
    this.addSql(
      `create unique index "pilot_register_usage_days_unique" on "pilot_register_usage_days" ("pilot_id", "day", "metric");`,
    )
    this.addSql(
      `create index "pilot_register_usage_days_org_day_idx" on "pilot_register_usage_days" ("organization_id", "day");`,
    )
    this.addSql(
      `create index "pilot_register_usage_days_org_pilot_day_idx" on "pilot_register_usage_days" ("organization_id", "pilot_id", "day");`,
    )

    this.addSql(
      `alter table "pilot_register_pilots" add "staging_pilot" boolean not null default false, add "staging_pilot_since" date null;`,
    )

    this.addSql(
      `alter table "pilot_register_usage_days" add constraint "pilot_register_usage_days_value_check" check (value >= 0);`,
    )
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "pilot_register_usage_days" cascade;`)

    this.addSql(`alter table "pilot_register_pilots" drop column "staging_pilot", drop column "staging_pilot_since";`)
  }
}
