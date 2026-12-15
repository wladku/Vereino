import { Migration } from '@mikro-orm/migrations'

// Issue #1529 (club access state spec phase 1, REQ-AS01, DD-AS02, DD-AS07; additive migration approved by the owner
// on #1529, 2026-12-13, Q-AS01): the club access state table, empty. No data is copied: `pilot_register access-state
// sync` writes every counted club's state once after the deploy.
export class Migration20261213121234_club_core extends Migration {
  override name = 'Migration20261213121234'

  override up(): void | Promise<void> {
    this.addSql(
      `create table "club_core_access_states" ("id" uuid not null default gen_random_uuid(), "organization_id" uuid not null, "tenant_id" uuid not null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "deleted_at" timestamptz null, "source" text not null, "status" text not null, "term_ends_on" date null, "first_paid_month" date null, "price_guaranteed_until" date null, "contact_email" text null, "restriction_stage" text null, "restriction_started_on" date null, "read_only_from" date null, "deletion_date" date null, "ending_30_sent_at" timestamptz null, "ending_7_sent_at" timestamptz null, "grace_notice_sent_at" timestamptz null, "read_only_notice_sent_at" timestamptz null, "deletion_30_sent_at" timestamptz null, "deletion_7_sent_at" timestamptz null, primary key ("id"));`,
    )
    this.addSql(
      `create index "club_core_access_states_tenant_stage_idx" on "club_core_access_states" ("tenant_id", "restriction_stage");`,
    )
    this.addSql(
      `create unique index "club_core_access_states_club_unique" on "club_core_access_states" ("tenant_id", "organization_id") where deleted_at is null;`,
    )
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "club_core_access_states" cascade;`)
  }
}
