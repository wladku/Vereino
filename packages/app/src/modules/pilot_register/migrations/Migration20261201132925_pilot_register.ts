import { Migration } from '@mikro-orm/migrations'

export class Migration20261201132925_pilot_register extends Migration {
  override name = 'Migration20261201132925'

  override up(): void | Promise<void> {
    this.addSql(
      `create table "pilot_register_snapshots" ("id" uuid not null default gen_random_uuid(), "organization_id" uuid not null, "tenant_id" uuid not null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "deleted_at" timestamptz null, "pilot_id" uuid not null, "month" date not null, "active_players" int not null, "tier_label" text null, "taken_at" timestamptz not null, primary key ("id"));`,
    )
    this.addSql(
      `create unique index "pilot_register_snapshots_pilot_month_unique" on "pilot_register_snapshots" ("pilot_id", "month");`,
    )
    this.addSql(
      `create index "pilot_register_snapshots_tenant_org_idx" on "pilot_register_snapshots" ("tenant_id", "organization_id");`,
    )

    this.addSql(
      `create table "pilot_register_tiers" ("id" uuid not null default gen_random_uuid(), "organization_id" uuid not null, "tenant_id" uuid not null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "deleted_at" timestamptz null, "label" text not null, "min_active_players" int not null, primary key ("id"));`,
    )
    this.addSql(
      `create unique index "pilot_register_tiers_min_unique" on "pilot_register_tiers" ("tenant_id", "organization_id", "min_active_players") where deleted_at is null;`,
    )
    this.addSql(
      `create unique index "pilot_register_tiers_label_unique" on "pilot_register_tiers" ("tenant_id", "organization_id", lower("label")) where deleted_at is null;`,
    )
    this.addSql(
      `create index "pilot_register_tiers_tenant_org_idx" on "pilot_register_tiers" ("tenant_id", "organization_id");`,
    )

    this.addSql(
      `alter table "pilot_register_snapshots" add constraint "pilot_register_snapshots_players_check" check (active_players >= 0);`,
    )

    this.addSql(
      `alter table "pilot_register_tiers" add constraint "pilot_register_tiers_min_check" check (min_active_players >= 0);`,
    )
  }
}
