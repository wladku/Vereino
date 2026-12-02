import { Migration } from '@mikro-orm/migrations'

// Issue #1020 (SZSP copy view spec REQ-SZ03, DD-SZ06; additive migrations approved by the owner on #1017, 2026-12-02,
// Q-SZ08): the "planned in SZSP" mark of a session — when, by whom and the fingerprint of the values the view showed.
export class Migration20261202053218_activities extends Migration {
  override name = 'Migration20261202053218'

  override up(): void | Promise<void> {
    this.addSql(`set local lock_timeout = '5s';`)
    this.addSql(
      `alter table "activities_occurrences" add "szsp_planned_at" timestamptz null, add "szsp_planned_by_person_id" uuid null, add "szsp_planned_fingerprint" text null;`,
    )
  }

  override down(): void | Promise<void> {
    this.addSql(`set local lock_timeout = '5s';`)
    this.addSql(
      `alter table "activities_occurrences" drop column if exists "szsp_planned_at", drop column if exists "szsp_planned_by_person_id", drop column if exists "szsp_planned_fingerprint";`,
    )
  }
}
