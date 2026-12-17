import { Migration } from '@mikro-orm/migrations'

// Issue #1690 (exercise library spec phase 1, E52-S02, DD-EX01, DD-EX07; the table approved as specified by the
// `## Default applied` comment on #1690, 2026-12-17, Q-EX10): `training_exercises`, the own and club exercises of a
// club, in the club's tenant. Generated with `yarn db:generate` against an unreachable database (never applied to a
// dev or real one); a new table only, so no lock on existing tables. `down()` is hand-written.
export class Migration20261217120839_training extends Migration {
  override name = 'Migration20261217120839'

  override up(): void | Promise<void> {
    this.addSql(
      `create table "training_exercises" ("id" uuid not null default gen_random_uuid(), "organization_id" uuid not null, "tenant_id" uuid not null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "deleted_at" timestamptz null, "author_person_id" uuid not null, "visibility" text not null, "section_id" uuid null, "discipline" text not null, "language" text not null, "name" text not null, "minutes" int not null, "organisation" text not null, "coaching_points" text not null, "image" jsonb null, "parts" text[] not null, "age_categories" text[] not null, "topics" text[] not null, "equipment" text[] not null, "players_min" int null, "players_max" int null, "origin" jsonb null, "published_exercise_id" uuid null, "published_visibility" text null, "published_version" int null, primary key ("id"));`,
    )
    this.addSql(
      `create index "training_exercises_tenant_org_idx" on "training_exercises" ("tenant_id", "organization_id");`,
    )
    this.addSql(
      `create index "training_exercises_org_discipline_idx" on "training_exercises" ("organization_id", "discipline");`,
    )
    this.addSql(
      `create index "training_exercises_org_visibility_idx" on "training_exercises" ("organization_id", "visibility");`,
    )
    this.addSql(
      `create index "training_exercises_org_author_idx" on "training_exercises" ("organization_id", "author_person_id");`,
    )
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "training_exercises" cascade;`)
  }
}
