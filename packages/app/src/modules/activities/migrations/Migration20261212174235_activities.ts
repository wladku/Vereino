import { Migration } from '@mikro-orm/migrations'

export class Migration20261212174235_activities extends Migration {
  override name = 'Migration20261212174235'

  override up(): void | Promise<void> {
    this.addSql(
      `create table "activities_competition_results" ("id" uuid not null default gen_random_uuid(), "organization_id" uuid not null, "tenant_id" uuid not null, "created_at" timestamptz not null, "updated_at" timestamptz not null, "deleted_at" timestamptz null, "occurrence_id" uuid not null, "person_id" uuid not null, "place" smallint null, "value" text null, primary key ("id"));`,
    )
    this.addSql(
      `create index "activities_competition_results_tenant_org_idx" on "activities_competition_results" ("tenant_id", "organization_id");`,
    )
    this.addSql(
      `create index "activities_competition_results_org_person_idx" on "activities_competition_results" ("organization_id", "person_id");`,
    )
    this.addSql(
      `create index "activities_competition_results_org_occurrence_idx" on "activities_competition_results" ("organization_id", "occurrence_id");`,
    )
    this.addSql(
      `create unique index "activities_competition_results_occurrence_person_unique" on "activities_competition_results" ("organization_id", "occurrence_id", "person_id") where deleted_at is null;`,
    )

    this.addSql(
      `alter table "activities_competition_results" add constraint "activities_competition_results_value_length" check ("value" is null or (char_length("value") >= 1 and char_length("value") <= 40));`,
    )
    this.addSql(
      `alter table "activities_competition_results" add constraint "activities_competition_results_place_range" check ("place" is null or ("place" >= 1 and "place" <= 999));`,
    )
    this.addSql(
      `alter table "activities_competition_results" add constraint "activities_competition_results_place_or_value" check ("place" is not null or "value" is not null);`,
    )
  }
}
