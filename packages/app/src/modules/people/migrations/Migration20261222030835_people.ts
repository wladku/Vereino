import { Migration } from '@mikro-orm/migrations'

// Issue #1848 (E53-S04; family invitations spec phase 3, Q-FI05): `people_invitation_links.created_by_user_id` becomes
// nullable; null marks a personal invitation link the reminder job `people:invitation-reminders` issued (no staff member
// took it). Ask First migration approved by the owner on #1756 (2026-12-21). Generated with `yarn db:generate` against
// an unreachable database (never applied to a dev or real one); `lock_timeout` added (S5.4). Dropping `not null` is a
// catalog change without a rewrite, and the previous release, which always writes the column, works on the new schema.
// The down migration first gives a job-issued link its own invited user as author (spec *Data Models*), then restores
// the constraint.
export class Migration20261222030835_people extends Migration {
  override name = 'Migration20261222030835'

  override up(): void | Promise<void> {
    this.addSql(`set local lock_timeout = '5s';`)
    this.addSql(`alter table "people_invitation_links" alter column "created_by_user_id" drop not null;`)
  }

  override down(): void | Promise<void> {
    this.addSql(`set local lock_timeout = '5s';`)
    this.addSql(
      `update "people_invitation_links" set "created_by_user_id" = "user_id" where "created_by_user_id" is null;`,
    )
    this.addSql(`alter table "people_invitation_links" alter column "created_by_user_id" set not null;`)
  }
}
