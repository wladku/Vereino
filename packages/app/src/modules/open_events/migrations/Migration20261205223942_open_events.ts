import { Migration } from '@mikro-orm/migrations'

// Issue #1114 (open tournaments spec phase 4, *Data Models* → `open_events_entries` check-in columns,
// `open_events_standings`, `open_events_category_stats.players_checked_in`; REQ-OE13, REQ-OE15, DD-OE14; the module's
// additive migrations pre-approved by the owner on #1075, 2026-12-02): the check-in of an accepted entry on the day, the
// final standings of team categories, and the players checked in that a category keeps after its entries are deleted.
export class Migration20261205223942_open_events extends Migration {
  override name = 'Migration20261205223942'

  override up(): void | Promise<void> {
    this.addSql(
      `create table "open_events_standings" ("id" uuid not null default gen_random_uuid(), "organization_id" uuid not null, "tenant_id" uuid not null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "deleted_at" timestamptz null, "category_id" uuid not null, "entry_id" uuid not null, "place" int not null, "published_at" timestamptz null, primary key ("id"));`,
    )
    this.addSql(
      `create unique index "open_events_standings_entry_unique" on "open_events_standings" ("organization_id", "entry_id") where deleted_at is null;`,
    )
    this.addSql(
      `create index "open_events_standings_org_category_idx" on "open_events_standings" ("organization_id", "category_id");`,
    )
    this.addSql(
      `create index "open_events_standings_tenant_org_idx" on "open_events_standings" ("tenant_id", "organization_id");`,
    )

    this.addSql(`alter table "open_events_category_stats" add "players_checked_in" int not null default 0;`)

    this.addSql(
      `alter table "open_events_entries" add "checked_in_at" timestamptz null, add "checked_in_players" int null, add "checked_in_by_user_id" uuid null;`,
    )
    this.addSql(
      `alter table "open_events_entries" add constraint "open_events_entries_checked_in_players_check" check (checked_in_players is null or checked_in_players between 1 and 60);`,
    )

    this.addSql(
      `alter table "open_events_standings" add constraint "open_events_standings_place_check" check (place between 1 and 200);`,
    )
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "open_events_standings" cascade;`)

    this.addSql(`alter table "open_events_category_stats" drop column "players_checked_in";`)

    this.addSql(
      `alter table "open_events_entries" drop constraint if exists "open_events_entries_checked_in_players_check";`,
    )
    this.addSql(
      `alter table "open_events_entries" drop column "checked_in_at", drop column "checked_in_players", drop column "checked_in_by_user_id";`,
    )
  }
}
