import { Migration } from '@mikro-orm/migrations'

export class Migration20261212174113_payments extends Migration {
  override name = 'Migration20261212174113'

  override up(): void | Promise<void> {
    this.addSql(
      `create table "payments_course_leaves" ("id" uuid not null default gen_random_uuid(), "organization_id" uuid not null, "tenant_id" uuid not null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "deleted_at" timestamptz null, "fee_id" uuid not null, "person_id" uuid not null, "membership_id" uuid not null, "left_on" date not null, "used_sessions" int not null, "basis_sessions" int not null, "charged_amount" int not null, "paid_amount" int not null, "owed_amount" int not null, "refund_amount" int not null, "settlement_charge_id" uuid null, "cancel_charge_ids" uuid[] not null, "status" text not null default 'proposed', "decision_reason" text null, "decided_at" timestamptz null, "decided_by_user_id" uuid null, primary key ("id"));`,
    )
    this.addSql(
      `create unique index "payments_course_leaves_org_fee_person_proposed_unique" on "payments_course_leaves" ("organization_id", "fee_id", "person_id") where status = 'proposed' and deleted_at is null;`,
    )
    this.addSql(
      `create index "payments_course_leaves_tenant_org_idx" on "payments_course_leaves" ("tenant_id", "organization_id");`,
    )
    this.addSql(
      `create index "payments_course_leaves_org_fee_idx" on "payments_course_leaves" ("organization_id", "fee_id");`,
    )

    this.addSql(`alter table "payments_settings" add "course_leave_rule" text not null default 'none';`)
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "payments_course_leaves" cascade;`)
    this.addSql(`alter table "payments_settings" drop column "course_leave_rule";`)
  }
}
