import { Migration } from '@mikro-orm/migrations'

export class Migration20261204130008_duties extends Migration {
  override name = 'Migration20261204130008'

  override up(): void | Promise<void> {
    this.addSql(`alter table "duties_signups" alter column "section_id" drop not null;`)

    this.addSql(`alter table "duties_slots" add "club_event_id" uuid null;`)
    this.addSql(`alter table "duties_slots" alter column "activity_id" drop not null;`)
    this.addSql(`alter table "duties_slots" alter column "group_id" drop not null;`)
    this.addSql(`alter table "duties_slots" alter column "occurrence_id" drop not null;`)
    this.addSql(`alter table "duties_slots" alter column "section_id" drop not null;`)
    this.addSql(
      `create index "duties_slots_org_club_event_idx" on "duties_slots" ("organization_id", "club_event_id");`,
    )
    this.addSql(
      `alter table "duties_slots" add constraint "duties_slots_target_check" check ((occurrence_id is not null and club_event_id is null and activity_id is not null and group_id is not null and section_id is not null and audience in ('group', 'section')) or (occurrence_id is null and club_event_id is not null and activity_id is null and group_id is null and audience = 'event'));`,
    )
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "duties_signups" alter column "section_id" set not null;`)

    this.addSql(`drop index "duties_slots_org_club_event_idx";`)
    this.addSql(`alter table "duties_slots" drop constraint if exists "duties_slots_target_check";`)
    this.addSql(`alter table "duties_slots" drop column "club_event_id";`)
    this.addSql(`alter table "duties_slots" alter column "occurrence_id" set not null;`)
    this.addSql(`alter table "duties_slots" alter column "activity_id" set not null;`)
    this.addSql(`alter table "duties_slots" alter column "group_id" set not null;`)
    this.addSql(`alter table "duties_slots" alter column "section_id" set not null;`)
  }
}
