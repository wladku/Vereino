import { Migration } from '@mikro-orm/migrations'

// Issue #1123 (web push spec phase 1, *Data Models*; the module and its additive migrations pre-approved by the owner
// on #1076, 2026-12-02): the three `web_push` tables — device subscriptions, preferences and the delivery outbox.

export class Migration20261203152521_web_push extends Migration {
  override name = 'Migration20261203152521'

  override up(): void | Promise<void> {
    this.addSql(
      `create table "web_push_deliveries" ("id" uuid not null default gen_random_uuid(), "organization_id" uuid not null, "tenant_id" uuid not null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "deleted_at" timestamptz null, "notification_id" uuid null, "notification_created_at" timestamptz null, "subscription_id" uuid not null, "user_id" uuid not null, "category" text not null, "urgent" boolean not null default false, "payload" text not null, "topic" text null, "status" text not null default 'queued', "not_before" timestamptz not null, "deferred" boolean not null default false, "expires_at" timestamptz not null, "next_attempt_at" timestamptz null, "lease_until" timestamptz null, "attempts" int not null default 0, "last_error_code" text null, "sent_at" timestamptz null, "settled_at" timestamptz null, "clicked_at" timestamptz null, primary key ("id"));`,
    )
    this.addSql(
      `create index "web_push_deliveries_org_user_sent_idx" on "web_push_deliveries" ("organization_id", "user_id", "sent_at");`,
    )
    this.addSql(
      `create index "web_push_deliveries_org_status_due_idx" on "web_push_deliveries" ("organization_id", "status", "not_before");`,
    )
    this.addSql(
      `create index "web_push_deliveries_tenant_org_idx" on "web_push_deliveries" ("tenant_id", "organization_id");`,
    )
    this.addSql(
      `alter table "web_push_deliveries" add constraint "web_push_deliveries_notification_subscription_unique" unique ("notification_id", "notification_created_at", "subscription_id");`,
    )

    this.addSql(
      `create table "web_push_preferences" ("id" uuid not null default gen_random_uuid(), "organization_id" uuid not null, "tenant_id" uuid not null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "deleted_at" timestamptz null, "user_id" uuid not null, "categories" jsonb not null, "quiet_enabled" boolean not null default true, "quiet_start" text not null default '21:00', "quiet_end" text not null default '07:00', "offer_dismissed_at" timestamptz null, primary key ("id"));`,
    )
    this.addSql(
      `create index "web_push_preferences_tenant_org_idx" on "web_push_preferences" ("tenant_id", "organization_id");`,
    )
    this.addSql(
      `alter table "web_push_preferences" add constraint "web_push_preferences_org_user_unique" unique ("organization_id", "user_id");`,
    )

    this.addSql(
      `create table "web_push_subscriptions" ("id" uuid not null default gen_random_uuid(), "organization_id" uuid not null, "tenant_id" uuid not null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "deleted_at" timestamptz null, "user_id" uuid not null, "endpoint" text not null, "endpoint_hash" text not null, "p256dh" text not null, "auth" text not null, "device_label" text not null, "locale" text null, "confirmed_at" timestamptz not null, "last_success_at" timestamptz null, "failure_count" int not null default 0, "first_failure_at" timestamptz null, primary key ("id"));`,
    )
    this.addSql(
      `create index "web_push_subscriptions_org_confirmed_idx" on "web_push_subscriptions" ("organization_id", "confirmed_at");`,
    )
    this.addSql(
      `create index "web_push_subscriptions_org_user_idx" on "web_push_subscriptions" ("organization_id", "user_id");`,
    )
    this.addSql(
      `create index "web_push_subscriptions_tenant_org_idx" on "web_push_subscriptions" ("tenant_id", "organization_id");`,
    )
    this.addSql(
      `alter table "web_push_subscriptions" add constraint "web_push_subscriptions_org_endpoint_unique" unique ("organization_id", "endpoint_hash");`,
    )
  }
}
