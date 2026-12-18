import { Migration } from '@mikro-orm/migrations'

// Issue #1723 (exercise library spec phase 2, E52-S03, DD-EX04, *Data Models* → `training_library_entries`; the column
// approved as specified by the `## Default applied` comment on #1690, 2026-12-17, Q-EX10): the discipline of a listed
// outline, so the library search filters its exercises by discipline. Existing rows take the default `football` and are
// corrected by the shell-only `yarn mercato training library-disciplines`. Generated with `yarn db:generate` against an
// unreachable database (never applied to a dev or real one); a constant default needs no table rewrite on PostgreSQL 11+.
export class Migration20261218000457_training extends Migration {
  override name = 'Migration20261218000457'

  override up(): void | Promise<void> {
    this.addSql(`alter table "training_library_entries" add "discipline" text not null default 'football';`)
    this.addSql(
      `create index "training_library_entries_discipline_idx" on "training_library_entries" ("tenant_id", "status", "visibility", "discipline");`,
    )
  }

  override down(): void | Promise<void> {
    this.addSql(`drop index "training_library_entries_discipline_idx";`)
    this.addSql(`alter table "training_library_entries" drop column "discipline";`)
  }
}
