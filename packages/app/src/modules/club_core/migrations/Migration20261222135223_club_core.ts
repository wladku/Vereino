import { Migration } from '@mikro-orm/migrations'

export class Migration20261222135223_club_core extends Migration {
  override name = 'Migration20261222135223'

  override up(): void | Promise<void> {
    this.addSql(`alter table "club_core_contracts" add "notes" text null;`)
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "club_core_contracts" drop column "notes";`)
  }
}
