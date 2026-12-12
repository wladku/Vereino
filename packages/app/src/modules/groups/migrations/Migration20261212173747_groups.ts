import { Migration } from '@mikro-orm/migrations'

// Issue #1502 (any-discipline spec phase 2, REQ-AD05, DD-AD05; additive migration approved by the owner on #1455,
// 2026-12-12, Q-AD10): a group's level entry of its section's discipline. Every existing group has none.
export class Migration20261212173747_groups extends Migration {
  override name = 'Migration20261212173747'

  override up(): void | Promise<void> {
    this.addSql(`alter table "groups_groups" add "level_entry_id" uuid null;`)
    this.addSql(`create index "groups_groups_org_level_idx" on "groups_groups" ("organization_id", "level_entry_id");`)
  }

  override down(): void | Promise<void> {
    this.addSql(`drop index "groups_groups_org_level_idx";`)
    this.addSql(`alter table "groups_groups" drop column "level_entry_id";`)
  }
}
