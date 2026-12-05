import { Migration } from '@mikro-orm/migrations'

// Issue #1139 (guardian account spec phase 1, *Data Models*, DD-GA01, DD-GA02, BR-GA1, BR-GA2, BR-GA6; the module and
// its additive migrations pre-approved by the owner on #1077, 2026-12-02): the membership rows that tie club accounts
// into one account, and the single-use handoff codes between club addresses. New tables only.

export class Migration20261203183431_account_links extends Migration {
  override name = 'Migration20261203183431'

  override up(): void | Promise<void> {
    this.addSql(
      `create table "account_links_handoffs" ("id" uuid not null default gen_random_uuid(), "organization_id" uuid not null, "tenant_id" uuid not null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "deleted_at" timestamptz null, "token_hash" text not null, "expires_at" timestamptz not null, "used_at" timestamptz null, "purpose" text not null, "host_tenant_id" uuid not null, "host_organization_id" uuid not null, "source_user_id" uuid null, "source_tenant_id" uuid null, "source_organization_id" uuid null, "target_membership_id" uuid null, "invitation_link_id" uuid null, "return_path" text null, primary key ("id"));`,
    )
    this.addSql(
      `alter table "account_links_handoffs" add constraint "account_links_handoffs_token_hash_unique" unique ("token_hash");`,
    )
    this.addSql(
      `create index "account_links_handoffs_scope_idx" on "account_links_handoffs" ("tenant_id", "organization_id");`,
    )

    this.addSql(
      `create table "account_links_memberships" ("id" uuid not null default gen_random_uuid(), "tenant_id" uuid not null, "organization_id" uuid not null, "user_id" uuid not null, "account_id" uuid not null, "is_origin" boolean not null, "linked_via" text not null, "password_synced_at" timestamptz null, "created_at" timestamptz not null, "updated_at" timestamptz not null, primary key ("id"));`,
    )
    this.addSql(
      `create index "account_links_memberships_scope_idx" on "account_links_memberships" ("tenant_id", "organization_id");`,
    )
    this.addSql(`create index "account_links_memberships_account_idx" on "account_links_memberships" ("account_id");`)
    this.addSql(
      `alter table "account_links_memberships" add constraint "account_links_memberships_account_tenant_uniq" unique ("account_id", "tenant_id");`,
    )
    this.addSql(
      `alter table "account_links_memberships" add constraint "account_links_memberships_user_uniq" unique ("user_id");`,
    )
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "account_links_handoffs" cascade;`)
    this.addSql(`drop table if exists "account_links_memberships" cascade;`)
  }
}
