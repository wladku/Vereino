import { Migration } from '@mikro-orm/migrations'

export class Migration20261215045053_activities extends Migration {
  override name = 'Migration20261215045053'

  override up(): void | Promise<void> {
    this.addSql(`alter table "activities_activities" add "public_notes" text null;`)
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "activities_activities" drop column "public_notes";`)
  }
}
