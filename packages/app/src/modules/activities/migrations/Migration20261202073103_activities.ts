import { Migration } from '@mikro-orm/migrations'

// Issue #1023 (SZSP copy view spec REQ-SZ10, DD-SZ06, DD-SZ10; additive migrations approved by the owner on #1017,
// 2026-12-02, Q-SZ08): the instant the outline reminder of a session went out.
export class Migration20261202073103_activities extends Migration {
  override name = 'Migration20261202073103'

  override up(): void | Promise<void> {
    this.addSql(`set local lock_timeout = '5s';`)
    this.addSql(`alter table "activities_occurrences" add "szsp_outline_reminded_at" timestamptz null;`)
  }

  override down(): void | Promise<void> {
    this.addSql(`set local lock_timeout = '5s';`)
    this.addSql(`alter table "activities_occurrences" drop column if exists "szsp_outline_reminded_at";`)
  }
}
