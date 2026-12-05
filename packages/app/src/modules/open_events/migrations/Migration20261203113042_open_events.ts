import { Migration } from '@mikro-orm/migrations'

// Issue #1111 (open tournaments spec phase 1, *Data Models*, DD-OE02, DD-OE05; the module and its additive migrations
// pre-approved by the owner on #1075, 2026-12-02): the sign-up settings of a club event and its categories.
export class Migration20261203113042_open_events extends Migration {
  override name = 'Migration20261203113042'

  override up(): void | Promise<void> {
    this.addSql(
      `create table "open_events_events" ("id" uuid not null default gen_random_uuid(), "organization_id" uuid not null, "tenant_id" uuid not null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "deleted_at" timestamptz null, "club_event_id" uuid not null, "signup_enabled" boolean not null default false, "signup_closes_at" timestamptz null, "contact_name" text null, "contact_email" text null, "contact_phone" text null, "rules_url" text null, "information_text" text null, "organizer_person_ids" uuid[] not null default '{}', "partner_clubs" jsonb not null default '[]', "event_starts_at" timestamptz null, "event_ends_at" timestamptz null, "cancelled_at" timestamptz null, primary key ("id"));`,
    )
    this.addSql(
      `create unique index "open_events_events_club_event_unique" on "open_events_events" ("organization_id", "club_event_id") where deleted_at is null;`,
    )
    this.addSql(
      `create index "open_events_events_tenant_org_idx" on "open_events_events" ("tenant_id", "organization_id");`,
    )

    this.addSql(
      `create table "open_events_categories" ("id" uuid not null default gen_random_uuid(), "organization_id" uuid not null, "tenant_id" uuid not null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "deleted_at" timestamptz null, "open_event_id" uuid not null, "name" text not null, "kind" text not null, "birth_year_from" int not null, "birth_year_to" int not null, "places" int null, "fee_standard" int not null, "fee_member" int null, "fee_partner" int null, "currency" text not null, "sort_order" int not null, primary key ("id"));`,
    )
    this.addSql(
      `create index "open_events_categories_org_event_idx" on "open_events_categories" ("organization_id", "open_event_id", "sort_order");`,
    )
    this.addSql(
      `create index "open_events_categories_tenant_org_idx" on "open_events_categories" ("tenant_id", "organization_id");`,
    )

    this.addSql(
      `alter table "open_events_events" add constraint "open_events_events_organizers_check" check (cardinality(organizer_person_ids) <= 5);`,
    )

    this.addSql(
      `alter table "open_events_categories" add constraint "open_events_categories_fees_check" check (fee_standard >= 0 and (fee_member is null or fee_member >= 0) and (fee_partner is null or fee_partner >= 0));`,
    )
    this.addSql(
      `alter table "open_events_categories" add constraint "open_events_categories_places_check" check (places is null or places between 1 and 500);`,
    )
    this.addSql(
      `alter table "open_events_categories" add constraint "open_events_categories_years_check" check (birth_year_from <= birth_year_to);`,
    )
    this.addSql(
      `alter table "open_events_categories" add constraint "open_events_categories_kind_check" check (kind in ('team', 'individual'));`,
    )
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "open_events_categories" cascade;`)
    this.addSql(`drop table if exists "open_events_events" cascade;`)
  }
}
