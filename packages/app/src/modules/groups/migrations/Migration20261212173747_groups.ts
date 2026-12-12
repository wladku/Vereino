import { Migration } from '@mikro-orm/migrations';

export class Migration20261212173747_groups extends Migration {

  override name = 'Migration20261212173747';

  override up(): void | Promise<void> {
    this.addSql(`alter table "groups_groups" add "level_entry_id" uuid null;`);
    this.addSql(`create index "groups_groups_org_level_idx" on "groups_groups" ("organization_id", "level_entry_id");`);
  }

  override down(): void | Promise<void> {
    this.addSql(`drop index "groups_groups_org_level_idx";`);
    this.addSql(`alter table "groups_groups" drop column "level_entry_id";`);
  }

}
