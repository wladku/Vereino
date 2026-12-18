import { Migration } from '@mikro-orm/migrations'

// Issue #1690 (exercise library spec phase 3, E52-S04, DD-EX02, DD-EX06, *Data Models* → `training_library_exercises`
// and `training_library_ratings`, `_uses`, `_reports`; approved as specified by the `## Default applied` comment on
// #1690, 2026-12-17: Q-EX10 the new library-tenant table, Q-EX11 the `subject` column and the unique keys
// `(subject, entry_id, rater_key)`). Additive: existing rating, use and report rows take `subject = 'outline'` (a
// constant default needs no table rewrite on PostgreSQL 11+). Generated with `yarn db:generate` against an unreachable
// database (never applied to a dev or real one).

export class Migration20261218104557_training extends Migration {
  override name = 'Migration20261218104557'

  override up(): void | Promise<void> {
    this.addSql(
      `create table "training_library_exercises" ("id" uuid not null default gen_random_uuid(), "organization_id" uuid not null, "tenant_id" uuid not null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "deleted_at" timestamptz null, "kind" text not null, "source_organization_id" uuid null, "source_exercise_id" uuid null, "starter_key" text null, "visibility" text not null, "status" text not null default 'listed', "discipline" text not null, "language" text not null, "name" text not null, "minutes" int not null, "organisation" text not null, "coaching_points" text not null, "image" jsonb null, "parts" text[] not null, "age_categories" text[] not null, "topics" text[] not null, "equipment" text[] not null, "players_min" int null, "players_max" int null, "credit" jsonb not null, "licence" text not null, "version" int not null default 1, "rating_sum" int not null default 0, "rating_count" int not null default 0, "user_count" int not null default 0, "report_count" int not null default 0, "published_at" timestamptz not null, primary key ("id"));`,
    )
    this.addSql(
      `create index "training_library_exercises_age_categories_gin" on "training_library_exercises" using gin ("age_categories");`,
    )
    this.addSql(
      `create index "training_library_exercises_topics_gin" on "training_library_exercises" using gin ("topics");`,
    )
    this.addSql(
      `create index "training_library_exercises_source_org_idx" on "training_library_exercises" ("tenant_id", "source_organization_id");`,
    )
    this.addSql(
      `create index "training_library_exercises_listing_idx" on "training_library_exercises" ("tenant_id", "status", "visibility", "discipline");`,
    )
    this.addSql(
      `create unique index "training_library_exercises_starter_unique" on "training_library_exercises" ("tenant_id", "starter_key", "language") where starter_key is not null;`,
    )
    this.addSql(
      `create unique index "training_library_exercises_source_unique" on "training_library_exercises" ("tenant_id", "source_organization_id", "source_exercise_id") where deleted_at is null and source_exercise_id is not null;`,
    )

    this.addSql(`drop index "training_library_ratings_entry_rater_unique";`)
    this.addSql(`alter table "training_library_ratings" add "subject" text not null default 'outline';`)
    this.addSql(
      `create unique index "training_library_ratings_subject_entry_rater_unique" on "training_library_ratings" ("subject", "entry_id", "rater_key");`,
    )

    this.addSql(`drop index "training_library_reports_entry_rater_unique";`)
    this.addSql(`alter table "training_library_reports" add "subject" text not null default 'outline';`)
    this.addSql(
      `create unique index "training_library_reports_subject_entry_rater_unique" on "training_library_reports" ("subject", "entry_id", "rater_key");`,
    )

    this.addSql(`drop index "training_library_uses_entry_rater_unique";`)
    this.addSql(`alter table "training_library_uses" add "subject" text not null default 'outline';`)
    this.addSql(
      `create unique index "training_library_uses_subject_entry_rater_unique" on "training_library_uses" ("subject", "entry_id", "rater_key");`,
    )
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "training_library_exercises" cascade;`)

    this.addSql(`drop index "training_library_ratings_subject_entry_rater_unique";`)
    this.addSql(`alter table "training_library_ratings" drop column "subject";`)
    this.addSql(
      `create unique index "training_library_ratings_entry_rater_unique" on "training_library_ratings" ("entry_id", "rater_key");`,
    )

    this.addSql(`drop index "training_library_reports_subject_entry_rater_unique";`)
    this.addSql(`alter table "training_library_reports" drop column "subject";`)
    this.addSql(
      `create unique index "training_library_reports_entry_rater_unique" on "training_library_reports" ("entry_id", "rater_key");`,
    )

    this.addSql(`drop index "training_library_uses_subject_entry_rater_unique";`)
    this.addSql(`alter table "training_library_uses" drop column "subject";`)
    this.addSql(
      `create unique index "training_library_uses_entry_rater_unique" on "training_library_uses" ("entry_id", "rater_key");`,
    )
  }
}
