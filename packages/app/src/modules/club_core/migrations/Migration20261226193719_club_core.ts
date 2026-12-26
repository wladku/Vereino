import { Migration } from '@mikro-orm/migrations'

// Issue #2027 (season plan and inspection pack spec phase 2, *Data Model*, Q3; Ask First AF-1 and AF-2 approved by the
// owner on #2021, 2026-12-26): `club_core_club_settings.training_plan_author` (text, not null, default `'coach'`), who
// writes the season plan of a team group — `coach` or `coordinator`, checked by `lib/settings.ts`. Generated with
// `yarn db:generate` against an unreachable database (never applied to a dev or real one); `lock_timeout` added for the
// DDL on the existing table (S5.4). Additive: a constant default adds no table rewrite on PostgreSQL 11+, existing rows
// read `coach` (the default `lib/settings.ts` gives a club without a row), and the previous release works on the new
// schema.
export class Migration20261226193719_club_core extends Migration {
  override name = 'Migration20261226193719'

  override up(): void | Promise<void> {
    this.addSql(`set local lock_timeout = '5s';`)
    this.addSql(`alter table "club_core_club_settings" add "training_plan_author" text not null default 'coach';`)
  }

  override down(): void | Promise<void> {
    this.addSql(`set local lock_timeout = '5s';`)
    this.addSql(`alter table "club_core_club_settings" drop column if exists "training_plan_author";`)
  }
}
