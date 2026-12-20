import { Migration } from '@mikro-orm/migrations'

// Guardian contacts from the coach's group page (#1801; migration approved by default on the issue, 2026-12-20): a read
// from the group page names the group (`group_id`), a read from a session's attendance list names the session as
// before (`occurrence_id`, now nullable), and a named check keeps exactly one of them. Every existing row has a session
// and no group, so the check holds without a backfill. The table stays append-only.
export class Migration20261220110246_activities extends Migration {
  override name = 'Migration20261220110246'

  override up(): void | Promise<void> {
    this.addSql(`alter table "activities_contact_access_log" add "group_id" uuid null;`)
    this.addSql(`alter table "activities_contact_access_log" alter column "occurrence_id" drop not null;`)
    this.addSql(
      `create index "activities_contact_access_log_org_group_created_idx" on "activities_contact_access_log" ("organization_id", "group_id", "created_at");`,
    )
    this.addSql(
      `alter table "activities_contact_access_log" add constraint "activities_contact_access_log_session_or_group" check ((occurrence_id IS NOT NULL) <> (group_id IS NOT NULL));`,
    )
  }

  // Rollback rule: the rows of group-page reads (`group_id is not null`) are the record of those reads (P-27) and are
  // never deleted to make room for a rollback; `set not null` fails while one exists, so nothing is lost silently.
  // Roll forward instead once such a row exists.
  override down(): void | Promise<void> {
    this.addSql(`drop index "activities_contact_access_log_org_group_created_idx";`)
    this.addSql(
      `alter table "activities_contact_access_log" drop constraint if exists "activities_contact_access_log_session_or_group";`,
    )
    this.addSql(`alter table "activities_contact_access_log" drop column "group_id";`)
    this.addSql(`alter table "activities_contact_access_log" alter column "occurrence_id" set not null;`)
  }
}
