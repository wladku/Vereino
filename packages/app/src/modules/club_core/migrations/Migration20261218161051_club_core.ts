import { Migration } from '@mikro-orm/migrations'

// Issue #1740 (section vocabulary spec phase 4, REQ-SV11; additive migration approved by the owner as Q-SV09 on #1649,
// 2026-12-18): the club override of the words for people — per section and club-wide. Both nullable, no backfill:
// null keeps the discipline default and the derived club rule.
export class Migration20261218161051_club_core extends Migration {
  override name = 'Migration20261218161051'

  override up(): void | Promise<void> {
    this.addSql(`set local lock_timeout = '5s';`)
    this.addSql(`alter table "club_core_club_settings" add "club_vocabulary" text null;`)
    this.addSql(`alter table "club_core_sections" add "vocabulary" text null;`)
  }

  override down(): void | Promise<void> {
    this.addSql(`set local lock_timeout = '5s';`)
    this.addSql(`alter table "club_core_club_settings" drop column if exists "club_vocabulary";`)
    this.addSql(`alter table "club_core_sections" drop column if exists "vocabulary";`)
  }
}
