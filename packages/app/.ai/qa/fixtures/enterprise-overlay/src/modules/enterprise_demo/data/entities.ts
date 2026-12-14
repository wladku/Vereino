import { OptionalProps } from '@mikro-orm/core'
import { Entity, PrimaryKey, Property } from '@mikro-orm/decorators/legacy'

/**
 * A schema-only stub of the fixture (#1568): it proves that the CLI generates, applies and rolls back the migrations of
 * a module from the overlaid package (`yarn db:generate`, `yarn db:migrate`, `yarn db:rollback --module enterprise_demo`;
 * `scripts/vereino-cli-db-overlay.mjs`). No route, command or job reads or writes it, and it holds no club data, so it
 * has no `tenant_id` and no club-tables entry. A real Enterprise table is tenant-scoped like any app table.
 */
@Entity({ tableName: 'enterprise_demo_markers' })
export class EnterpriseDemoMarker {
  [OptionalProps]?: 'createdAt'

  @PrimaryKey({ type: 'uuid', defaultRaw: 'gen_random_uuid()' })
  id!: string

  @Property({ name: 'label', type: 'text' })
  label!: string

  @Property({ name: 'created_at', type: Date, onCreate: () => new Date() })
  createdAt: Date = new Date()
}
