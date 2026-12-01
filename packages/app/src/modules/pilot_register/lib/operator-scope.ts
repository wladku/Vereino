// The operator scope and the production switch of the pilot register (pilot register spec *Domain Vocabulary* →
// Operator scope, Production instance; DD-PR01, DD-PR04, Q-PR02; #993). Both come from the environment only, never
// from a request: without valid operator ids the module does nothing and its routes answer 503 `configuration_missing`.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export type OperatorScope = { tenantId: string; organizationId: string }

type Env = Readonly<Record<string, string | undefined>>

function uuidOf(value: string | undefined): string | null {
  const trimmed = value?.trim() ?? ''
  return UUID.test(trimmed) ? trimmed.toLowerCase() : null
}

/** The operator tenant and organization from the environment, or null when either is missing or not a UUID. */
export function readOperatorScope(env: Env): OperatorScope | null {
  const tenantId = uuidOf(env.VEREINO_OPERATOR_TENANT_ID)
  const organizationId = uuidOf(env.VEREINO_OPERATOR_ORGANIZATION_ID)
  return tenantId && organizationId ? { tenantId, organizationId } : null
}

/** The configured ids one by one (for `init-operator-scope`, which may create the tenant under them). */
export function configuredOperatorIds(env: Env): { tenantId: string | null; organizationId: string | null } {
  return {
    tenantId: uuidOf(env.VEREINO_OPERATOR_TENANT_ID),
    organizationId: uuidOf(env.VEREINO_OPERATOR_ORGANIZATION_ID),
  }
}

function isTrue(value: string | undefined): boolean {
  return ['1', 'true', 'yes', 'on'].includes((value ?? '').trim().toLowerCase())
}

/** `VEREINO_ENVIRONMENT=production`: new rows are counted (DD-PR04). */
export function isProductionInstance(env: Env): boolean {
  return (env.VEREINO_ENVIRONMENT ?? '').trim() === 'production'
}

/**
 * Whether a counted row may act now (start capture; later snapshots, status moves, reminders): on production, or
 * where the integration runner allows it (`VEREINO_PILOT_REGISTER_ALLOW_NON_PRODUCTION`, refused by the boot check on
 * deployed hosts). A staging copy of the production database thus acts on nothing.
 */
export function registerMayAct(env: Env): boolean {
  return isProductionInstance(env) || isTrue(env.VEREINO_PILOT_REGISTER_ALLOW_NON_PRODUCTION)
}
