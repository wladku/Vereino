import { Migration } from '@mikro-orm/migrations'
import { buildEncryptionMapBackfillSql } from '@open-mercato/shared/lib/encryption/migration-backfill'

export class Migration20261207131430_facilities extends Migration {
  override name = 'Migration20261207131430'

  override up(): void | Promise<void> {
    this.addSql(
      `alter table "facilities_rentals" add "billing_name" text null, add "billing_address" text null, add "billing_tax_id" text null, add "needs_invoice" boolean not null default false;`,
    )
    // #1244: the tenants' stored `facilities:rental` maps gain the three billing columns, so existing clubs encrypt
    // them too (the map is copied to a tenant when it is created; a field added later needs this backfill).
    this.addSql(
      buildEncryptionMapBackfillSql({
        entityId: 'facilities:rental',
        fields: [{ field: 'billing_name' }, { field: 'billing_address' }, { field: 'billing_tax_id' }],
      }),
    )
  }

  override down(): void | Promise<void> {
    this.addSql(
      `alter table "facilities_rentals" drop column "billing_name", drop column "billing_address", drop column "billing_tax_id", drop column "needs_invoice";`,
    )
  }
}
