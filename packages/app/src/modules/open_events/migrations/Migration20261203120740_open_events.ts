import { Migration } from '@mikro-orm/migrations'

// Issue #1112 (open tournaments spec phase 2, *Data Models*, DD-OE06, DD-OE07, DD-OE14; the module's additive
// migrations pre-approved by the owner on #1075, 2026-12-02): the entries of an open event, their confirmation and
// status links, and the counts a category keeps after its entries are deleted.
export class Migration20261203120740_open_events extends Migration {
  override name = 'Migration20261203120740'

  override up(): void | Promise<void> {
    this.addSql(
      `create table "open_events_category_stats" ("id" uuid not null default gen_random_uuid(), "organization_id" uuid not null, "tenant_id" uuid not null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "deleted_at" timestamptz null, "category_id" uuid not null, "entries_confirmed" int not null, "entries_accepted" int not null, "entries_rejected" int not null, "entries_withdrawn" int not null, "computed_at" timestamptz not null, primary key ("id"));`,
    )
    this.addSql(
      `create unique index "open_events_category_stats_category_unique" on "open_events_category_stats" ("organization_id", "category_id") where deleted_at is null;`,
    )
    this.addSql(
      `create index "open_events_category_stats_tenant_org_idx" on "open_events_category_stats" ("tenant_id", "organization_id");`,
    )

    this.addSql(
      `create table "open_events_confirmation_links" ("id" uuid not null default gen_random_uuid(), "organization_id" uuid not null, "tenant_id" uuid not null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "deleted_at" timestamptz null, "token_hash" text not null, "expires_at" timestamptz not null, "used_at" timestamptz null, "entry_id" uuid not null, primary key ("id"));`,
    )
    this.addSql(
      `alter table "open_events_confirmation_links" add constraint "open_events_confirmation_links_token_hash_unique" unique ("token_hash");`,
    )
    this.addSql(
      `create index "open_events_confirmation_links_org_entry_idx" on "open_events_confirmation_links" ("organization_id", "entry_id");`,
    )
    this.addSql(
      `create index "open_events_confirmation_links_tenant_org_idx" on "open_events_confirmation_links" ("tenant_id", "organization_id");`,
    )

    this.addSql(
      `create table "open_events_entries" ("id" uuid not null default gen_random_uuid(), "organization_id" uuid not null, "tenant_id" uuid not null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "deleted_at" timestamptz null, "open_event_id" uuid not null, "category_id" uuid not null, "kind" text not null, "state" text not null, "source" text not null, "team_name" text null, "club_name" text null, "players_count" int null, "birth_year" int null, "entrant_key" text not null, "email_key" text not null, "fee_tier_claim" text not null, "partner_club_id" uuid null, "waiting_since" timestamptz null, "locale" text null, "rules_accepted_at" timestamptz not null, "privacy_acknowledged_at" timestamptz not null, "information_text_changed_at" timestamptz null, "confirmed_at" timestamptz null, "decided_at" timestamptz null, "decided_by_user_id" uuid null, "closed_at" timestamptz null, "contact_first_name" text not null, "contact_last_name" text not null, "contact_email" text not null, "contact_phone" text not null, "child_first_name" text null, "child_last_name" text null, "child_club_name" text null, "note" text null, "decision_reason" text null, primary key ("id"));`,
    )
    this.addSql(
      `create index "open_events_entries_org_email_key_idx" on "open_events_entries" ("organization_id", "email_key");`,
    )
    this.addSql(
      `create unique index "open_events_entries_org_category_entrant_live_unique" on "open_events_entries" ("organization_id", "category_id", "entrant_key") where state in ('unconfirmed', 'new', 'waiting', 'accepted');`,
    )
    this.addSql(
      `create index "open_events_entries_org_category_state_waiting_idx" on "open_events_entries" ("organization_id", "category_id", "state", "waiting_since");`,
    )
    this.addSql(
      `create index "open_events_entries_org_event_category_state_idx" on "open_events_entries" ("organization_id", "open_event_id", "category_id", "state");`,
    )
    this.addSql(
      `create index "open_events_entries_tenant_org_idx" on "open_events_entries" ("tenant_id", "organization_id");`,
    )

    this.addSql(
      `create table "open_events_entry_links" ("id" uuid not null default gen_random_uuid(), "organization_id" uuid not null, "tenant_id" uuid not null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "deleted_at" timestamptz null, "token_hash" text not null, "expires_at" timestamptz not null, "used_count" int not null default 0, "last_used_at" timestamptz null, "entry_id" uuid not null, primary key ("id"));`,
    )
    this.addSql(
      `alter table "open_events_entry_links" add constraint "open_events_entry_links_token_hash_unique" unique ("token_hash");`,
    )
    this.addSql(
      `create index "open_events_entry_links_org_entry_idx" on "open_events_entry_links" ("organization_id", "entry_id");`,
    )
    this.addSql(
      `create index "open_events_entry_links_tenant_org_idx" on "open_events_entry_links" ("tenant_id", "organization_id");`,
    )

    this.addSql(
      `alter table "open_events_entries" add constraint "open_events_entries_players_check" check (players_count is null or players_count between 1 and 60);`,
    )
    this.addSql(
      `alter table "open_events_entries" add constraint "open_events_entries_source_check" check (source in ('form', 'organiser'));`,
    )
    this.addSql(
      `alter table "open_events_entries" add constraint "open_events_entries_state_check" check (state in ('unconfirmed', 'new', 'waiting', 'accepted', 'rejected', 'withdrawn', 'cancelled'));`,
    )
    this.addSql(
      `alter table "open_events_entries" add constraint "open_events_entries_kind_check" check (kind in ('team', 'individual'));`,
    )
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "open_events_entry_links" cascade;`)
    this.addSql(`drop table if exists "open_events_confirmation_links" cascade;`)
    this.addSql(`drop table if exists "open_events_category_stats" cascade;`)
    this.addSql(`drop table if exists "open_events_entries" cascade;`)
  }
}
