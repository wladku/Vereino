import { Migration } from '@mikro-orm/migrations'

// Issue #1581 (coach substitutions spec phase 1, DD-CS04; additive migration approved by the owner as Q-CS09 on
// #1542, 2026-12-13): who confirms a cover request a colleague accepted — the coordinator by default.
export class Migration20261213230939_club_core extends Migration {
  override name = 'Migration20261213230939'

  override up(): void | Promise<void> {
    this.addSql(`set local lock_timeout = '5s';`)
    this.addSql(`alter table "club_core_club_settings" add "cover_confirmation" text not null default 'coordinator';`)
  }

  override down(): void | Promise<void> {
    this.addSql(`set local lock_timeout = '5s';`)
    this.addSql(`alter table "club_core_club_settings" drop column if exists "cover_confirmation";`)
  }
}
