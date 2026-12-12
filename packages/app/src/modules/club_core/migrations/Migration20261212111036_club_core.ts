import { Migration } from '@mikro-orm/migrations'

// Issue #1501 (any-discipline spec phase 1, REQ-AD01, DD-AD04; additive migration approved by the owner on #1455,
// 2026-12-12, Q-AD10): the section's discipline. Every existing section becomes football through the default.
export class Migration20261212111036_club_core extends Migration {
  override name = 'Migration20261212111036'

  override up(): void | Promise<void> {
    this.addSql(`set local lock_timeout = '5s';`)
    this.addSql(`alter table "club_core_sections" add "discipline" text not null default 'football';`)
  }

  override down(): void | Promise<void> {
    this.addSql(`set local lock_timeout = '5s';`)
    this.addSql(`alter table "club_core_sections" drop column if exists "discipline";`)
  }
}
