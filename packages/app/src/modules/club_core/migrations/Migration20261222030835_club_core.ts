import { Migration } from '@mikro-orm/migrations'

// Issue #1848 (E53-S04; family invitations spec phase 3, REQ-FI05, Q-FI04): `club_core_club_settings.invitation_reminder_days`
// (smallint, not null, default 5, 0–30; 0 = no reminder), the days after the invitation before `people:invitation-reminders`
// sends its one reminder to a family that has not joined. Ask First migration approved by the owner on #1756
// (2026-12-21). Generated with `yarn db:generate` against an unreachable database (never applied to a dev or real one);
// `lock_timeout` added for the DDL on the existing table (S5.4). Additive: a `not null default` adds no table rewrite on
// PostgreSQL 11+, existing rows read 5 (the default `lib/settings.ts` gives a club without a row), and the previous
// release works on the new schema.
export class Migration20261222030835_club_core extends Migration {
  override name = 'Migration20261222030835'

  override up(): void | Promise<void> {
    this.addSql(`set local lock_timeout = '5s';`)
    this.addSql(`alter table "club_core_club_settings" add "invitation_reminder_days" smallint not null default 5;`)
    this.addSql(
      `alter table "club_core_club_settings" add constraint "club_core_club_settings_invitation_reminder_days_check" check (invitation_reminder_days between 0 and 30);`,
    )
  }

  override down(): void | Promise<void> {
    this.addSql(`set local lock_timeout = '5s';`)
    this.addSql(
      `alter table "club_core_club_settings" drop constraint if exists "club_core_club_settings_invitation_reminder_days_check";`,
    )
    this.addSql(`alter table "club_core_club_settings" drop column if exists "invitation_reminder_days";`)
  }
}
