import { Migration } from '@mikro-orm/migrations';

export class Migration20261212114742_payments extends Migration {

  override name = 'Migration20261212114742';

  override up(): void | Promise<void> {
    this.addSql(`alter table "payments_fees" add "instalments" jsonb null;`);
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "payments_fees" drop column "instalments";`);
  }

}
