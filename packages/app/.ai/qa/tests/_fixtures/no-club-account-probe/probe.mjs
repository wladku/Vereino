// The no-club account probe (#1894, municipality view PC-6): a QA-only process that boots the app the way the `mercato`
// CLI does and sets up what an optional module's shell command does for a tenant that holds no club (the shape of the
// operator tenant, `pilot_register init-operator-scope`): a `directory` tenant with one organization, its own key and
// encryption maps, no club settings row and no `people` person; one auth role declared by a fixture module's
// `setup.defaultRoleFeatures` and seeded by the platform's `ensureCustomRoleAcls`; and one user of that role, written
// invited by the foundation's `createAccount` and e-mailed the foundation's `sendAccountInvitation`. The running app
// has no module that declares such a role, so the fixture module is added to the module list here only.
//
// Usage (cwd = packages/app, a private QUEUE_BASE_DIR): node .ai/qa/tests/_fixtures/no-club-account-probe/probe.mjs '<json>'
//   input: { name, email, role, features, locale }
//   the last stdout line is the JSON result `{ tenantId, organizationId, userId, roleFeatures, invitation }`.
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const input = JSON.parse(process.argv[2] ?? '{}')
if (!process.env.QUEUE_BASE_DIR) throw new Error('[internal] the probe needs a private QUEUE_BASE_DIR')

const { bootstrapFromAppRoot, compileAppSourceFile } = await import('@open-mercato/shared/lib/bootstrap/dynamicLoader')
const bootstrapData = await bootstrapFromAppRoot(process.cwd())
const { registerCliModules, getCliModules, getDefaultEncryptionMaps } =
  await import('@open-mercato/shared/modules/registry')
registerCliModules(bootstrapData.modules)
const di = await import('@open-mercato/shared/lib/di/container')
const { Organization, Tenant } = await import('@open-mercato/core/modules/directory/data/entities')
const { Role, RoleAcl } = await import('@open-mercato/core/modules/auth/data/entities')
const { ensureCustomRoleAcls, ensureRoles, upsertSetupEncryptionMaps } =
  await import('@open-mercato/core/modules/auth/lib/setup-app')
const { rebuildHierarchyForTenant } = await import('@open-mercato/core/modules/directory/lib/hierarchy')
const { createKmsService } = await import('@open-mercato/shared/lib/encryption/kms')
const { isTenantDataEncryptionEnabled } = await import('@open-mercato/shared/lib/encryption/toggles')

async function load(relative) {
  const source = path.join(process.cwd(), 'src', relative)
  // Under the app root, so the bundle's package imports resolve from the app's `node_modules`.
  const outFile = path.join(
    process.cwd(),
    'node_modules',
    '.cache',
    'vereino-probe',
    `no-club-account-${relative.replace(/[\\/.[\]]/g, '_')}.mjs`,
  )
  return import(pathToFileURL(await compileAppSourceFile(source, { appRoot: process.cwd(), outFile })).href)
}

const accounts = await load('modules/foundation/services/accounts.ts')
const { jobCommandContext } = await load('modules/foundation/services/authorize-scoped.ts')

/** The fixture module: an optional module that declares one auth role of a tenant holding no club. */
const fixtureModule = {
  id: 'qa_no_club_probe',
  setup: { defaultRoleFeatures: { [input.role]: [...input.features] } },
}

const container = await di.createRequestContainer()
const em = container.resolve('em').fork()

// The tenant and its organization, as `pilot_register init-operator-scope` creates the operator's.
const now = new Date()
const scope = await em.transactional(async (tx) => {
  const tenant = tx.create(Tenant, { name: input.name, isActive: true, createdAt: now, updatedAt: now })
  tx.persist(tenant)
  await tx.flush()
  const organization = tx.create(Organization, {
    name: input.name,
    slug: null,
    tenant,
    isActive: true,
    depth: 0,
    ancestorIds: [],
    childIds: [],
    descendantIds: [],
    logoPreserveAspectRatio: false,
    createdAt: now,
    updatedAt: now,
  })
  tx.persist(organization)
  await tx.flush()
  return { tenantId: tenant.id, organizationId: organization.id }
})
if (isTenantDataEncryptionEnabled()) {
  const kms = createKmsService()
  if (kms.isHealthy()) await kms.createTenantDek(scope.tenantId)
  await upsertSetupEncryptionMaps(em, scope.tenantId, scope.organizationId, getDefaultEncryptionMaps(getCliModules()))
}
await rebuildHierarchyForTenant(em, scope.tenantId)

// The module's role, seeded from its `setup.defaultRoleFeatures` by the platform (as `auth sync-role-acls` would).
await ensureRoles(em, { roleNames: [input.role], tenantId: scope.tenantId })
await ensureCustomRoleAcls(em, scope.tenantId, [...getCliModules(), fixtureModule])
const role = await em.fork().findOneOrFail(Role, { tenantId: scope.tenantId, name: input.role, deletedAt: null })
const acl = await em.fork().findOne(RoleAcl, { role: role.id, tenantId: scope.tenantId, deletedAt: null })

// The invited user (no password) and the invitation e-mail, in the given language.
const { userId } = await accounts.createAccount(
  { email: input.email, roles: [input.role], sendInviteEmail: false, auditActor: 'system:cli:qa no-club probe' },
  jobCommandContext(container, scope),
)
const invitation = await accounts.sendAccountInvitation(container, scope, userId, input.name, input.locale, 'club')

const result = { ...scope, userId, roleFeatures: acl?.featuresJson ?? null, invitation }
process.stdout.write(`\n${JSON.stringify(result)}\n`, () => process.exit(0))
