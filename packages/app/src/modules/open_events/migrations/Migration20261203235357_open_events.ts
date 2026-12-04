import { Migration } from '@mikro-orm/migrations'

// Issue #1113 (open tournaments spec phase 3, *Data Models* → `open_events_entries` fee columns, DD-OE09, BR-OE7; the
// module's additive migrations pre-approved by the owner on #1075, 2026-12-02): the confirmed fee tier, the amount fixed
// at acceptance, the cached fee state and the scalar id of the fee's `payments` charge.
export class Migration20261203235357_open_events extends Migration {
  override name = 'Migration20261203235357'

  override up(): void | Promise<void> {
    this.addSql(
      `alter table "open_events_entries" add "fee_tier" text null, add "fee_amount" int null, add "fee_state" text not null default 'none', add "fee_paid_at" timestamptz null, add "charge_id" uuid null;`,
    )
    this.addSql(
      `alter table "open_events_entries" add constraint "open_events_entries_fee_amount_check" check (fee_amount is null or fee_amount >= 0);`,
    )
    this.addSql(
      `alter table "open_events_entries" add constraint "open_events_entries_fee_tier_check" check (fee_tier is null or fee_tier in ('standard', 'member', 'partner'));`,
    )
    this.addSql(
      `alter table "open_events_entries" add constraint "open_events_entries_fee_state_check" check (fee_state in ('none', 'due', 'paid', 'cancelled'));`,
    )
  }

  override down(): void | Promise<void> {
    this.addSql(`alter table "open_events_entries" drop constraint if exists "open_events_entries_fee_amount_check";`)
    this.addSql(`alter table "open_events_entries" drop constraint if exists "open_events_entries_fee_tier_check";`)
    this.addSql(`alter table "open_events_entries" drop constraint if exists "open_events_entries_fee_state_check";`)
    this.addSql(
      `alter table "open_events_entries" drop column "fee_tier", drop column "fee_amount", drop column "fee_state", drop column "fee_paid_at", drop column "charge_id";`,
    )
  }
}
