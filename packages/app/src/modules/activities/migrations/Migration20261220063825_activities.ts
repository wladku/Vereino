import { Migration } from '@mikro-orm/migrations'

export class Migration20261220063825_activities extends Migration {
  override name = 'Migration20261220063825'

  override up(): void | Promise<void> {
    this.addSql(`alter table "activities_occurrences" add "cancelled_at" timestamptz null;`)
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "activities_occurrences" drop column "cancelled_at";`)
  }
}
