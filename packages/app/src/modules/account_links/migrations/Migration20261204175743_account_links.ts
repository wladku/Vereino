import { Migration } from '@mikro-orm/migrations'

export class Migration20261204175743_account_links extends Migration {
  override name = 'Migration20261204175743'

  override up(): void | Promise<void> {
    this.addSql(`alter table "account_links_memberships" add "password_fingerprint" text null;`)
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "account_links_memberships" drop column "password_fingerprint";`)
  }
}
