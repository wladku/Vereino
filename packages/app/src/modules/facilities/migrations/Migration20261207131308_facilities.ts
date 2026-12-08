import { Migration } from '@mikro-orm/migrations'
import { buildEncryptionMapBackfillSql } from '@open-mercato/shared/lib/encryption/migration-backfill'

export class Migration20261207131308_facilities extends Migration {
  override name = 'Migration20261207131308'

  override up(): void | Promise<void> {
    this.addSql(
      `create table "facilities_rental_series" ("id" uuid not null default gen_random_uuid(), "organization_id" uuid not null, "tenant_id" uuid not null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "deleted_at" timestamptz null, "place_id" uuid not null, "renter_type" text not null, "renter_id" uuid null, "renter_display_name" text not null, "renter_category" text not null, "contact_name" text null, "contact_phone" text null, "contact_email" text null, "contact_locale" text null, "recurrence_rule" text not null, "exdates" text null, "starts_on" date not null, "ends_on" date not null, "start_time" text not null, "units" smallint not null, "cancelled_at" timestamptz null, "notes" text null, "billing_name" text null, "billing_address" text null, "billing_tax_id" text null, "needs_invoice" boolean not null default false, primary key ("id"));`,
    )
    this.addSql(
      `create index "facilities_rental_series_tenant_org_idx" on "facilities_rental_series" ("tenant_id", "organization_id");`,
    )
    this.addSql(
      `create index "facilities_rental_series_org_place_start_idx" on "facilities_rental_series" ("organization_id", "place_id", "starts_on");`,
    )

    this.addSql(`alter table "facilities_rentals" add "series_id" uuid null;`)
    this.addSql(
      `create index "facilities_rentals_org_series_idx" on "facilities_rentals" ("organization_id", "series_id");`,
    )
    // The tenants that exist already get the new `facilities:rental_series` encryption map (S5.6): a map is copied to a
    // tenant only when it is created, so without this the series' renter, contact, notes and billing columns of an
    // existing club would be written in plain text.
    this.addSql(
      buildEncryptionMapBackfillSql({
        entityId: 'facilities:rental_series',
        fields: [
          { field: 'renter_display_name' },
          { field: 'contact_name' },
          { field: 'contact_phone' },
          { field: 'contact_email' },
          { field: 'notes' },
          { field: 'billing_name' },
          { field: 'billing_address' },
          { field: 'billing_tax_id' },
        ],
      }),
    )
  }

  override down(): void | Promise<void> {
    this.addSql(`drop index "facilities_rentals_org_series_idx";`)
    this.addSql(`alter table "facilities_rentals" drop column "series_id";`)
    this.addSql(`drop table if exists "facilities_rental_series" cascade;`)
  }
}
