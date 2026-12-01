import { Migration } from '@mikro-orm/migrations'

// Issue #968 (pilot club seed spec PL-D06, Q-PL02; approved by the owner on #968, 2026-11-30): the ledger of
// `club_core seed-pilot`, one row per seeded record keyed by its natural key, unique per organization.
export class Migration20261201021338_club_core extends Migration {
  override name = 'Migration20261201021338'

  override up(): void | Promise<void> {
    this.addSql(`set local lock_timeout = '5s';`)
    this.addSql(
      `create table "club_core_pilot_seed_items" ("id" uuid not null default gen_random_uuid(), "organization_id" uuid not null, "tenant_id" uuid not null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "deleted_at" timestamptz null, "item_key" text not null, "module" text not null, "entity" text not null, "record_id" uuid null, "value" text null, primary key ("id"));`,
    )
    this.addSql(
      `create index "club_core_pilot_seed_items_tenant_org_idx" on "club_core_pilot_seed_items" ("tenant_id", "organization_id");`,
    )
    this.addSql(
      `alter table "club_core_pilot_seed_items" add constraint "club_core_pilot_seed_items_org_key_unique" unique ("organization_id", "item_key");`,
    )
  }

  override down(): void | Promise<void> {
    this.addSql(`set local lock_timeout = '5s';`)
    this.addSql(`drop table if exists "club_core_pilot_seed_items" cascade;`)
  }
}
