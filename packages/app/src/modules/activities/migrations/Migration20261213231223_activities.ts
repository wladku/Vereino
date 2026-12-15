import { Migration } from '@mikro-orm/migrations'

export class Migration20261213231223_activities extends Migration {
  override name = 'Migration20261213231223'

  override up(): void | Promise<void> {
    this.addSql(
      `alter table "activities_occurrences" add "completed_by_person_id" uuid null, add "completed_at" timestamptz null;`,
    )
  }

  override down(): void | Promise<void> {
    this.addSql(
      `alter table "activities_occurrences" drop column "completed_by_person_id", drop column "completed_at";`,
    )
  }
}
