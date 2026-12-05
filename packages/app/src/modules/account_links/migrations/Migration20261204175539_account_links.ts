import { Migration } from '@mikro-orm/migrations'

// Issue #1142 (guardian account spec phase 4, *Data Models* → `account_links_merge_requests`, J-GA05, DD-GA10; the
// module's additive migrations pre-approved by the owner on #1077, 2026-12-02): the merge requests of an existing
// second account, in the receiving club's scope. A new table only.

export class Migration20261204175539_account_links extends Migration {
  override name = 'Migration20261204175539'

  override up(): void | Promise<void> {
    this.addSql(
      `create table "account_links_merge_requests" ("id" uuid not null default gen_random_uuid(), "organization_id" uuid not null, "tenant_id" uuid not null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "deleted_at" timestamptz null, "account_id" uuid not null, "receiving_user_id" uuid not null, "joining_user_id" uuid not null, "joining_tenant_id" uuid not null, "joining_organization_id" uuid not null, "code_receiving_hash" text not null, "code_joining_hash" text not null, "attempts" int not null default 0, "expires_at" timestamptz not null, "state" text not null, "ended_at" timestamptz null, primary key ("id"));`,
    )
    this.addSql(
      `create index "account_links_merge_requests_receiving_idx" on "account_links_merge_requests" ("receiving_user_id", "state");`,
    )
    this.addSql(
      `create index "account_links_merge_requests_scope_idx" on "account_links_merge_requests" ("tenant_id", "organization_id");`,
    )
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "account_links_merge_requests" cascade;`)
  }
}
