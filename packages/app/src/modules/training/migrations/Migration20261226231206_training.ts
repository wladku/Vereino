import { Migration } from '@mikro-orm/migrations'

// Issue #2028 (season plan and inspection pack spec phase 3, *Data Model* → `training_outlines` (changed); Ask First
// AF-1 approved by the owner on #2021, 2026-12-26): the coordinator's review of an outline — `review_status` (default
// `draft`, so every existing row reads `draft` without a backfill), `reviewed_by_person_id`, `reviewed_at`,
// `review_note`. Generated with `yarn db:generate` against an unreachable database (never applied to a dev or real
// one). Additive: the previous release does not read the new columns.

export class Migration20261226231206_training extends Migration {
  override name = 'Migration20261226231206'

  override up(): void | Promise<void> {
    this.addSql(
      `alter table "training_outlines" add "review_status" text not null default 'draft', add "reviewed_by_person_id" uuid null, add "reviewed_at" timestamptz null, add "review_note" text null;`,
    )
  }

  override down(): void | Promise<void> {
    this.addSql(
      `alter table "training_outlines" drop column "review_status", drop column "reviewed_by_person_id", drop column "reviewed_at", drop column "review_note";`,
    )
  }
}
