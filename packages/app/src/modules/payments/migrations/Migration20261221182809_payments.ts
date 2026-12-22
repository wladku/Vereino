import { Migration } from '@mikro-orm/migrations'

export class Migration20261221182809_payments extends Migration {
  override name = 'Migration20261221182809'

  override up(): void | Promise<void> {
    this.addSql(
      `alter table "payments_payments" add "collector_type" text null, add "collector_id" uuid null, add "collector_label" text null, add "origin" text null;`,
    )
    this.addSql(
      `create index "payments_payments_org_external_collector_idx" on "payments_payments" ("organization_id", "collector_type", "collector_id", "paid_on");`,
    )
  }

  override down(): void | Promise<void> {
    this.addSql(`drop index "payments_payments_org_external_collector_idx";`)
    this.addSql(
      `alter table "payments_payments" drop column "collector_type", drop column "collector_id", drop column "collector_label", drop column "origin";`,
    )
  }
}
