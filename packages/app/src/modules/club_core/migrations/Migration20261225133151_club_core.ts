import { Migration } from '@mikro-orm/migrations'

// Issue #1953: `club_core_access_states.restriction_cause` (text, nullable, no default, no backfill), the cause of a
// club's restriction — `pilot_ended` or `payment_overdue` (`RESTRICTION_CAUSES` of `lib/access-state.ts`); null reads
// as `pilot_ended`, the only cause before #1953. Ask First migration approved by the owner on #1953 (2026-12-25).
// Generated with `yarn db:generate` against an unreachable database (never applied to a dev or real one);
// `lock_timeout` added for the DDL on the existing table (S5.4). Additive: a nullable column without a default adds no
// table rewrite, existing rows read null, and the previous release works on the new schema.
export class Migration20261225133151_club_core extends Migration {
  override name = 'Migration20261225133151'

  override up(): void | Promise<void> {
    this.addSql(`set local lock_timeout = '5s';`)
    this.addSql(`alter table "club_core_access_states" add "restriction_cause" text null;`)
  }

  override down(): void | Promise<void> {
    this.addSql(`set local lock_timeout = '5s';`)
    this.addSql(`alter table "club_core_access_states" drop column if exists "restriction_cause";`)
  }
}
