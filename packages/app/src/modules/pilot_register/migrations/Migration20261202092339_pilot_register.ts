import { Migration } from '@mikro-orm/migrations'

export class Migration20261202092339_pilot_register extends Migration {
  override name = 'Migration20261202092339'

  override up(): void | Promise<void> {
    this.addSql(
      `alter table "pilot_register_pilots" add "lapse_stage" text null, add "lapse_started_on" date null, add "lapse_grace_notice_sent_at" timestamptz null, add "lapse_read_only_notice_sent_at" timestamptz null, add "lapse_deletion_30_sent_at" timestamptz null, add "lapse_deletion_7_sent_at" timestamptz null;`,
    )
    this.addSql(
      `create index "pilot_register_pilots_lapse_idx" on "pilot_register_pilots" ("lapse_stage", "club_tenant_id");`,
    )
  }

  override down(): void | Promise<void> {
    this.addSql(`drop index "pilot_register_pilots_lapse_idx";`)
    this.addSql(
      `alter table "pilot_register_pilots" drop column "lapse_stage", drop column "lapse_started_on", drop column "lapse_grace_notice_sent_at", drop column "lapse_read_only_notice_sent_at", drop column "lapse_deletion_30_sent_at", drop column "lapse_deletion_7_sent_at";`,
    )
  }
}
