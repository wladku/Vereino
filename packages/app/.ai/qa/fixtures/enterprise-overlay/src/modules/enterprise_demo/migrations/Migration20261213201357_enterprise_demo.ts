import { Migration } from '@mikro-orm/migrations';

export class Migration20261213201357_enterprise_demo extends Migration {

  override name = 'Migration20261213201357';

  override up(): void | Promise<void> {
    this.addSql(`create table "enterprise_demo_markers" ("id" uuid not null default gen_random_uuid(), "label" text not null, "created_at" timestamptz not null, primary key ("id"));`);
  }

  override down(): void | Promise<void> {
    this.addSql(`drop table if exists "enterprise_demo_markers";`);
  }

}
