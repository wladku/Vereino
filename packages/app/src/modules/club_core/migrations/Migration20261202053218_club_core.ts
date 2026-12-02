import { Migration } from '@mikro-orm/migrations'

// Issue #1020 (SZSP copy view spec REQ-SZ01, DD-SZ02, DD-SZ03; additive migrations approved by the owner on #1017,
// 2026-12-02, Q-SZ08): the club's PZPN certification level (null = not certified) and the sections that form the
// certified school.
export class Migration20261202053218_club_core extends Migration {
  override name = 'Migration20261202053218'

  override up(): void | Promise<void> {
    this.addSql(`set local lock_timeout = '5s';`)
    this.addSql(`alter table "club_core_club_settings" add "pzpn_certification_level" text null;`)
    this.addSql(`alter table "club_core_sections" add "pzpn_school" boolean not null default false;`)
  }

  override down(): void | Promise<void> {
    this.addSql(`set local lock_timeout = '5s';`)
    this.addSql(`alter table "club_core_club_settings" drop column if exists "pzpn_certification_level";`)
    this.addSql(`alter table "club_core_sections" drop column if exists "pzpn_school";`)
  }
}
