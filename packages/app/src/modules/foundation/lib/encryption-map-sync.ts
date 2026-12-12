// The encryption map sync of existing tenants (#1433): the pure rules of `foundation encryption-keys sync-maps` and of
// the club restore's map step. The platform copies the modules' declared maps (`encryption.ts`) to a tenant only when the
// tenant is created (`setupInitialTenant`), so a map a module declares or extends later never reaches the clubs that
// exist already, and their new columns would be written in plain text. The sync compares a tenant's stored maps with the
// declared ones and plans what to add: a missing map in every scope (tenant, organization) the tenant keeps maps in, and
// the missing fields of a map it has. It never removes a map or a field and never re-activates a map someone switched
// off. The I/O lives in `services/encryption-map-sync.ts`.

export type MapFieldRule = { field: string; hashField?: string | null }
export type DeclaredMap = { entityId: string; fields: MapFieldRule[]; keyScope?: string }
export type StoredMap = {
  id: string
  entityId: string
  organizationId: string | null
  fields: unknown
  isActive: boolean
}

export type MapInsert = { entityId: string; organizationId: string | null; fields: MapFieldRule[] }
export type MapAppend = { id: string; entityId: string; organizationId: string | null; fields: MapFieldRule[] }
export type MapSyncPlan = {
  inserts: MapInsert[]
  appends: MapAppend[]
  /** Maps a module declares that are stored switched off (`is_active = false`) in this tenant: left as they are. */
  inactive: string[]
}

function ruleOf(raw: unknown): MapFieldRule | null {
  if (!raw || typeof raw !== 'object') return null
  const { field, hashField } = raw as { field?: unknown; hashField?: unknown }
  if (typeof field !== 'string' || field.trim() === '') return null
  return typeof hashField === 'string' && hashField !== ''
    ? { field: field.trim(), hashField }
    : { field: field.trim() }
}

/** The field rules of a stored `fields_json` (an array, or its JSON text); anything else holds no rule. */
export function storedFieldRules(raw: unknown): MapFieldRule[] {
  let list = raw
  if (typeof raw === 'string') {
    try {
      list = JSON.parse(raw) as unknown
    } catch {
      return []
    }
  }
  if (!Array.isArray(list)) return []
  return list.map(ruleOf).filter((rule): rule is MapFieldRule => rule !== null)
}

/**
 * The tenant-scoped maps the modules declare, one per entity: a system-scoped map is resolved from module code, never
 * from `encryption_maps`, so it is left out; two declarations of one entity are merged, first field rule wins.
 */
export function declaredTenantMaps(maps: readonly DeclaredMap[]): DeclaredMap[] {
  const byEntity = new Map<string, MapFieldRule[]>()
  for (const map of maps) {
    if (map.keyScope === 'system') continue
    const fields = byEntity.get(map.entityId) ?? []
    for (const rule of storedFieldRules(map.fields)) {
      if (!fields.some((known) => known.field === rule.field)) fields.push(rule)
    }
    byEntity.set(map.entityId, fields)
  }
  return [...byEntity]
    .filter(([, fields]) => fields.length > 0)
    .map(([entityId, fields]) => ({ entityId, fields }))
    .sort((a, b) => a.entityId.localeCompare(b.entityId))
}

const scopeKey = (organizationId: string | null) => organizationId ?? ''

/**
 * What to add to one tenant's stored maps so that every scope it keeps maps in holds every declared map with every
 * declared field. A tenant without a live map of its own (encryption was off when it was created, or a deleted club)
 * gets nothing: the sync completes maps, it does not switch encryption on for a tenant.
 */
export function planMapSync(declared: readonly DeclaredMap[], stored: readonly StoredMap[]): MapSyncPlan {
  const plan: MapSyncPlan = { inserts: [], appends: [], inactive: [] }
  const scopes = new Map<string, string | null>()
  for (const map of stored) {
    if (map.isActive) scopes.set(scopeKey(map.organizationId), map.organizationId)
  }
  const inactive = new Set<string>()
  for (const [, organizationId] of [...scopes].sort(([a], [b]) => a.localeCompare(b))) {
    for (const map of declared) {
      const rows = stored.filter(
        (row) => row.entityId === map.entityId && scopeKey(row.organizationId) === scopeKey(organizationId),
      )
      if (rows.length === 0) {
        plan.inserts.push({ entityId: map.entityId, organizationId, fields: map.fields.map((rule) => ({ ...rule })) })
        continue
      }
      const live = rows.find((row) => row.isActive)
      if (!live) {
        inactive.add(map.entityId)
        continue
      }
      const present = new Set(rows.flatMap((row) => storedFieldRules(row.fields).map((rule) => rule.field)))
      const missing = map.fields.filter((rule) => !present.has(rule.field))
      if (missing.length > 0) {
        plan.appends.push({
          id: live.id,
          entityId: map.entityId,
          organizationId,
          fields: missing.map((r) => ({ ...r })),
        })
      }
    }
  }
  plan.inactive = [...inactive].sort()
  return plan
}

/** The fields per entity a plan adds: the columns whose existing values the sync encrypts afterwards. */
export function addedFieldsByEntity(plan: MapSyncPlan): Map<string, MapFieldRule[]> {
  const added = new Map<string, MapFieldRule[]>()
  for (const change of [...plan.inserts, ...plan.appends]) {
    const fields = added.get(change.entityId) ?? []
    for (const rule of change.fields) {
      if (!fields.some((known) => known.field === rule.field)) fields.push(rule)
    }
    added.set(change.entityId, fields)
  }
  return added
}

/** Whether a plan changes nothing. */
export function isEmptyPlan(plan: MapSyncPlan): boolean {
  return plan.inserts.length === 0 && plan.appends.length === 0
}

/** The JSON a stored map row gets for its rules (`{ field }` or `{ field, hashField }`, as the platform writes them). */
export function fieldsJson(fields: readonly MapFieldRule[]): string {
  return JSON.stringify(
    fields.map((rule) => (rule.hashField ? { field: rule.field, hashField: rule.hashField } : { field: rule.field })),
  )
}

/**
 * A stored value the platform sealed (`<iv>:<ciphertext>:<tag>:v1`, AES-GCM with a 12-byte IV and a 16-byte tag, in
 * standard base64; an empty ciphertext segment is a sealed empty string), as a regular expression both JavaScript and
 * PostgreSQL (`~`) read alike. A JSON column keeps the value as a JSON string, hence the optional quotes of its text
 * (`{0,1}`, never `?`: the SQL goes through `em.execute`, which would bind a `?` as a parameter).
 * Used to narrow the sync's read to the values that are no ciphertext (#1523): every deploy runs the sync with
 * `--reencrypt`, and a club's ciphertext must not be loaded on each deploy only to be skipped.
 */
export const SEALED_VALUE_PATTERN = '^"{0,1}[A-Za-z0-9+/]{16}:[A-Za-z0-9+/]*={0,2}:[A-Za-z0-9+/]{22}==:v1"{0,1}$'

/** The SQL condition "this column holds a value that is no ciphertext", for a quoted column name; binds nothing. */
export function plainValueCondition(quotedColumn: string): string {
  return `(${quotedColumn} is not null and ${quotedColumn}::text !~ '${SEALED_VALUE_PATTERN}')`
}

/** The ORM property names a map field may have: as written (snake_case) and in camelCase. */
export function propertyCandidates(field: string): string[] {
  const camel = field.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase())
  return camel === field ? [field] : [field, camel]
}
