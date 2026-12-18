import { Migration } from '@mikro-orm/migrations'

// Issue #1732 (training outline attachments spec phase 1, DD-OA01; the additive column approved by the owner on #1694,
// 2026-12-17, Q-OA04): `training_outlines.files`, the PDFs and photos of a whole outline. Generated with
// `yarn db:generate` against an unreachable database (never applied to a dev or real one); existing rows read `[]`.
export class Migration20261218070718_training extends Migration {
  override name = 'Migration20261218070718'

  override up(): void | Promise<void> {
    this.addSql(`alter table "training_outlines" add "files" jsonb not null default '[]';`)
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "training_outlines" drop column "files";`)
  }
}
