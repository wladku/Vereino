import { Migration } from '@mikro-orm/migrations'

// Issue #1896 (epic #1840): `club_core_club_settings.organiser_legal_form` (text, nullable, no default), the optional
// legal form of the club's organiser — one of `ORGANISER_LEGAL_FORMS` of `lib/settings.ts`, checked by the settings
// library; null = not given. Ask First migration approved by the owner on #1896 (2026-12-21/22). Generated with
// `yarn db:generate` against an unreachable database (never applied to a dev or real one); `lock_timeout` added for
// the DDL on the existing table (S5.4). Additive: a nullable column without a default adds no table rewrite, existing
// rows read null (the default `lib/settings.ts` gives a club without a row), and the previous release works on the new
// schema.
export class Migration20261222190858_club_core extends Migration {
  override name = 'Migration20261222190858'

  override up(): void | Promise<void> {
    this.addSql(`set local lock_timeout = '5s';`)
    this.addSql(`alter table "club_core_club_settings" add "organiser_legal_form" text null;`)
  }

  override down(): void | Promise<void> {
    this.addSql(`set local lock_timeout = '5s';`)
    this.addSql(`alter table "club_core_club_settings" drop column if exists "organiser_legal_form";`)
  }
}
