import { Migration } from '@mikro-orm/migrations'

// Issue #922 (parent lifts spec REQ-LF02, Q-LF02, Q-LF03; approved by default on #919, 2026-11-28): the self consent
// `join_lifts_at`, nullable timestamptz (set = joined parent lifts at that instant, null = never joined or withdrawn).
export class Migration20261129001146_people extends Migration {
  override name = 'Migration20261129001146'

  override up(): void | Promise<void> {
    this.addSql(`set local lock_timeout = '5s';`)
    this.addSql(`alter table "people_persons" add "join_lifts_at" timestamptz null;`)
  }

  override down(): void | Promise<void> {
    this.addSql(`set local lock_timeout = '5s';`)
    this.addSql(`alter table "people_persons" drop column if exists "join_lifts_at";`)
  }
}
