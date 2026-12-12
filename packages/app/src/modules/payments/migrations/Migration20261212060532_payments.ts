import { Migration } from '@mikro-orm/migrations'

// Course fees phase 1 (`.ai/specs/2026-12-11-vereino-course-fees-paid-upfront.md`, Q-CF11 approved by the owner on
// #1456, 2026-12-12; #1489): a course fee's sessions, due date and late-join rule; the kind of a generation run and the
// course fee of a `course` run; the session basis of a course charge. Additive: nullable or defaulted columns, no
// backfill (every existing run is a month's generation, `kind = 'period'`).

export class Migration20261212060532_payments extends Migration {
  override name = 'Migration20261212060532'

  override up(): void | Promise<void> {
    this.addSql(`alter table "payments_charges" add "course_basis" int null;`)

    this.addSql(
      `alter table "payments_charge_generations" add "kind" text not null default 'period', add "fee_id" uuid null;`,
    )

    this.addSql(
      `alter table "payments_fees" add "session_count" int null, add "due_on" date null, add "late_join_rule" text null;`,
    )
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "payments_charge_generations" drop column "kind", drop column "fee_id";`)

    this.addSql(`alter table "payments_charges" drop column "course_basis";`)

    this.addSql(
      `alter table "payments_fees" drop column "session_count", drop column "due_on", drop column "late_join_rule";`,
    )
  }
}
