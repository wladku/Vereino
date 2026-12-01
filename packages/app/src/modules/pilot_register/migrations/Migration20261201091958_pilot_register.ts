import { Migration } from '@mikro-orm/migrations'

export class Migration20261201091958_pilot_register extends Migration {
  override name = 'Migration20261201091958'

  override up(): void | Promise<void> {
    this.addSql(
      `create table "pilot_register_pilots" ("id" uuid not null default gen_random_uuid(), "organization_id" uuid not null, "tenant_id" uuid not null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "deleted_at" timestamptz null, "club_tenant_id" uuid not null, "club_organization_id" uuid not null, "club_name" text not null, "club_slug" text null, "club_time_zone" text not null, "club_locale" text not null, "counted" boolean not null default false, "status" text not null default 'awaiting_activation', "start_date" date null, "length_months" smallint not null default 3, "end_date" date null, "first_paid_month" date null, "first_paid_month_overridden" boolean not null default false, "decided_at" timestamptz null, "agreed_tier_label" text null, "club_deleted_at" timestamptz null, "reminder_30_sent_at" timestamptz null, "reminder_7_sent_at" timestamptz null, "note" text null, primary key ("id"));`,
    )
    this.addSql(
      `create unique index "pilot_register_pilots_club_org_unique" on "pilot_register_pilots" ("club_organization_id");`,
    )
    this.addSql(
      `create index "pilot_register_pilots_counted_idx" on "pilot_register_pilots" ("organization_id", "counted");`,
    )
    this.addSql(
      `create index "pilot_register_pilots_status_end_idx" on "pilot_register_pilots" ("organization_id", "status", "end_date");`,
    )
    this.addSql(
      `create index "pilot_register_pilots_tenant_org_idx" on "pilot_register_pilots" ("tenant_id", "organization_id");`,
    )
    this.addSql(
      `alter table "pilot_register_pilots" add constraint "pilot_register_pilots_length_check" check (length_months between 1 and 36);`,
    )
  }
}
