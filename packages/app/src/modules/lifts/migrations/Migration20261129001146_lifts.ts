import { Migration } from '@mikro-orm/migrations'

// Issue #922 (parent lifts spec phase 1, *Data Models*, Q-LF01, Q-LF02; approved by default on #919, 2026-11-28): the
// four `lifts` tables — offers, requests, their passengers and the notice acknowledgements.
export class Migration20261129001146_lifts extends Migration {
  override name = 'Migration20261129001146'

  override up(): void | Promise<void> {
    this.addSql(
      `create table "lifts_notice_acknowledgements" ("id" uuid not null default gen_random_uuid(), "organization_id" uuid not null, "tenant_id" uuid not null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "deleted_at" timestamptz null, "person_id" uuid not null, "notice_version" text not null, "acknowledged_at" timestamptz not null, primary key ("id"));`,
    )
    this.addSql(
      `create index "lifts_notice_acknowledgements_tenant_org_idx" on "lifts_notice_acknowledgements" ("tenant_id", "organization_id");`,
    )
    this.addSql(
      `alter table "lifts_notice_acknowledgements" add constraint "lifts_notice_acknowledgements_person_version_unique" unique ("organization_id", "person_id", "notice_version");`,
    )

    this.addSql(
      `create table "lifts_offers" ("id" uuid not null default gen_random_uuid(), "organization_id" uuid not null, "tenant_id" uuid not null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "deleted_at" timestamptz null, "occurrence_id" uuid not null, "group_id" uuid not null, "section_id" uuid not null, "session_end_at" timestamptz not null, "direction" text not null, "driver_person_id" uuid not null, "driver_kind" text not null, "seats" smallint not null, "seats_taken" smallint not null default 0, "pickup_place" text not null, "pickup_time" text not null, "note" text null, "status" text not null default 'open', "pair_id" uuid null, primary key ("id"));`,
    )
    this.addSql(
      `create unique index "lifts_offers_open_driver_unique" on "lifts_offers" ("organization_id", "occurrence_id", "direction", "driver_person_id") where status = 'open' and deleted_at is null;`,
    )
    this.addSql(`create index "lifts_offers_org_driver_idx" on "lifts_offers" ("organization_id", "driver_person_id");`)
    this.addSql(
      `create index "lifts_offers_org_session_end_idx" on "lifts_offers" ("organization_id", "session_end_at");`,
    )
    this.addSql(
      `create index "lifts_offers_org_occurrence_idx" on "lifts_offers" ("organization_id", "occurrence_id", "direction", "status");`,
    )
    this.addSql(`create index "lifts_offers_tenant_org_idx" on "lifts_offers" ("tenant_id", "organization_id");`)

    this.addSql(
      `create table "lifts_request_children" ("id" uuid not null default gen_random_uuid(), "organization_id" uuid not null, "tenant_id" uuid not null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "deleted_at" timestamptz null, "request_id" uuid not null, "passenger_person_id" uuid not null, "occurrence_id" uuid not null, "direction" text not null, "active" boolean not null default true, primary key ("id"));`,
    )
    this.addSql(
      `create unique index "lifts_request_children_active_unique" on "lifts_request_children" ("organization_id", "occurrence_id", "direction", "passenger_person_id") where active = true and deleted_at is null;`,
    )
    this.addSql(`create index "lifts_request_children_request_idx" on "lifts_request_children" ("request_id");`)
    this.addSql(
      `create index "lifts_request_children_tenant_org_idx" on "lifts_request_children" ("tenant_id", "organization_id");`,
    )

    this.addSql(
      `create table "lifts_requests" ("id" uuid not null default gen_random_uuid(), "organization_id" uuid not null, "tenant_id" uuid not null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "deleted_at" timestamptz null, "occurrence_id" uuid not null, "group_id" uuid not null, "section_id" uuid not null, "session_end_at" timestamptz not null, "direction" text not null, "requester_person_id" uuid not null, "target_offer_id" uuid null, "proposed_offer_id" uuid null, "offer_id" uuid null, "pickup_place" text not null, "message" text null, "status" text not null default 'open', "audience" text not null default 'circle', "needs_confirmation" boolean not null default false, "driver_confirmed_at" timestamptz null, "guardian_confirmed_at" timestamptz null, "decided_at" timestamptz null, "decided_by_person_id" uuid null, primary key ("id"));`,
    )
    this.addSql(
      `create index "lifts_requests_org_session_end_idx" on "lifts_requests" ("organization_id", "session_end_at");`,
    )
    this.addSql(`create index "lifts_requests_org_offer_idx" on "lifts_requests" ("organization_id", "offer_id");`)
    this.addSql(
      `create index "lifts_requests_org_requester_idx" on "lifts_requests" ("organization_id", "requester_person_id");`,
    )
    this.addSql(
      `create index "lifts_requests_org_occurrence_idx" on "lifts_requests" ("organization_id", "occurrence_id", "direction", "status");`,
    )
    this.addSql(`create index "lifts_requests_tenant_org_idx" on "lifts_requests" ("tenant_id", "organization_id");`)

    this.addSql(
      `alter table "lifts_offers" add constraint "lifts_offers_seats_taken_check" check (seats_taken >= 0 and seats_taken <= seats);`,
    )
    this.addSql(`alter table "lifts_offers" add constraint "lifts_offers_seats_check" check (seats between 1 and 8);`)
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "lifts_request_children" cascade;`)
    this.addSql(`drop table if exists "lifts_requests" cascade;`)
    this.addSql(`drop table if exists "lifts_offers" cascade;`)
    this.addSql(`drop table if exists "lifts_notice_acknowledgements" cascade;`)
  }
}
