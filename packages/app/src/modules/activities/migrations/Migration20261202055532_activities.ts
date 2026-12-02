import { Migration } from '@mikro-orm/migrations'

// Issue #1022 (SZSP copy view spec REQ-SZ07…REQ-SZ09, DD-SZ06, DD-SZ10, DD-SZ12; additive migrations approved by the
// owner on #1017, 2026-12-02, Q-SZ08): the "copied to SZSP" mark of a session's attendance, the instant the lock
// reminder went out, and the coordinator's per-player SZSP status override.
export class Migration20261202055532_activities extends Migration {
  override name = 'Migration20261202055532'

  override up(): void | Promise<void> {
    this.addSql(`set local lock_timeout = '5s';`)
    this.addSql(`alter table "activities_attendances" add "szsp_status_override" text null;`)
    this.addSql(
      `alter table "activities_occurrences" add "szsp_copied_at" timestamptz null, add "szsp_copied_by_person_id" uuid null, add "szsp_copied_fingerprint" text null, add "szsp_lock_reminded_at" timestamptz null;`,
    )
  }

  override down(): void | Promise<void> {
    this.addSql(`set local lock_timeout = '5s';`)
    this.addSql(`alter table "activities_attendances" drop column if exists "szsp_status_override";`)
    this.addSql(
      `alter table "activities_occurrences" drop column if exists "szsp_copied_at", drop column if exists "szsp_copied_by_person_id", drop column if exists "szsp_copied_fingerprint", drop column if exists "szsp_lock_reminded_at";`,
    )
  }
}
