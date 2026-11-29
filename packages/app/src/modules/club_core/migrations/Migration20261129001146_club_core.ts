import { Migration } from '@mikro-orm/migrations'

// Issue #922 (parent lifts spec REQ-LF01, Q-LF02; approved by default on #919, 2026-11-28): the club setting
// `lifts_enabled`, whether parent lifts are on for the whole club (off by default).
export class Migration20261129001146_club_core extends Migration {
  override name = 'Migration20261129001146'

  override up(): void | Promise<void> {
    this.addSql(`set local lock_timeout = '5s';`)
    this.addSql(`alter table "club_core_club_settings" add "lifts_enabled" boolean not null default false;`)
  }

  override down(): void | Promise<void> {
    this.addSql(`set local lock_timeout = '5s';`)
    this.addSql(`alter table "club_core_club_settings" drop column if exists "lifts_enabled";`)
  }
}
