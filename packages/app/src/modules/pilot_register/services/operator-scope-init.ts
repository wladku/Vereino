// `pilot_register init-operator-scope` (pilot register spec *Proposed Solution* 1, DD-PR01, DD-PR10, Q-PR02, Q-PR03;
// #993): the instance's one operator tenant — a `directory` tenant "Vereino operator" with one organization, its own
// data-encryption key and encryption maps — with one role, `operator`, that holds only `pilot_register.view` and
// `pilot_register.manage`, and the operator's user (no password; an invitation to set it). Nothing else: no club
// settings row, no club job state, no club role, so no club loop of Vereino meets this tenant. Since the operator CRM
// (operator CRM spec DD-CR02, DD-CR06; #1444) the role also holds the CRM's features, and the tenant gets the upstream
// `customers` seed and the "Vereino pilots" pipeline.
//
// Idempotent: with `VEREINO_OPERATOR_TENANT_ID` and `VEREINO_OPERATOR_ORGANIZATION_ID` configured it creates the
// tenant and organization under exactly those ids (or finds them); without them it creates new ids for the operator
// to put into the configuration. The role and its features are ensured on every run; the user is created once per
// e-mail (`--email`), invited to set the password by an e-mail in `--locale` (#999), and a user who still has no password
// gets a fresh invitation.
import type { EntityManager } from '@mikro-orm/postgresql'
import type { AwilixContainer } from 'awilix'
import { Role, RoleAcl, User, UserRole } from '@open-mercato/core/modules/auth/data/entities'
import { emailHashLookupValues } from '@open-mercato/core/modules/auth/lib/emailHash'
import { ensureRoles, upsertSetupEncryptionMaps } from '@open-mercato/core/modules/auth/lib/setup-app'
import { Organization, Tenant } from '@open-mercato/core/modules/directory/data/entities'
import { rebuildHierarchyForTenant } from '@open-mercato/core/modules/directory/lib/hierarchy'
import { createKmsService } from '@open-mercato/shared/lib/encryption/kms'
import { isTenantDataEncryptionEnabled } from '@open-mercato/shared/lib/encryption/toggles'
import { getCliModules, getDefaultEncryptionMaps } from '@open-mercato/shared/modules/registry'
import { features as customerFeatures } from '@open-mercato/core/modules/customers/acl'
import { CustomerPipeline, CustomerPipelineStage } from '@open-mercato/core/modules/customers/data/entities'
import { findOneWithDecryption, findWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import { createAccount, jobCommandContext, sendAccountInvitation } from '@/modules/foundation'
import { operatorCrmFeatures, VEREINO_PILOTS_PIPELINE_NAME, vereinoPilotStages } from '../lib/crm-operator'
import { configuredOperatorIds } from '../lib/operator-scope'

export const OPERATOR_TENANT_NAME = 'Vereino operator'
export const OPERATOR_ROLE = 'operator'
export const OPERATOR_FEATURES = ['pilot_register.view', 'pilot_register.manage'] as const
/**
 * Every feature of the `operator` role: the register's, and the CRM's of the operator CRM spec (Q-CR04, #1444): every
 * installed `customers.*` feature except the mailbox (`customers.email.*`), plus `dashboards.view` for its widgets and
 * `auth.users.list` for the owner picker.
 */
export function operatorRoleFeatures(): string[] {
  return [...OPERATOR_FEATURES, ...operatorCrmFeatures(customerFeatures.map((feature) => feature.id))]
}
/** The system actor of the operator account's audit entry (#1051). */
export const OPERATOR_INIT_AUDIT_ACTOR = 'system:cli:pilot_register init-operator-scope'

export type OperatorInitOptions = { email: string | null; name: string | null; locale: string }

export type OperatorInitResult = {
  status: 'created' | 'exists'
  tenantId: string
  organizationId: string
  /** Whether the ids came from the configuration; otherwise the operator puts them there. */
  configured: boolean
  role: string
  /** The CRM's "Vereino pilots" pipeline (operator CRM spec DD-CR06): its id, and what this run created. */
  crm: { pipelineId: string; pipelineCreated: boolean; stagesCreated: number }
  /** The operator user named by `--email`, or null without one. */
  user: { id: string; created: boolean } | null
  /**
   * The invitation e-mailed to set the password, in `--locale`: for a new user (`new_user`), or a fresh one for a user
   * who still has no password (`again`); null when the user has a password or no `--email` was given.
   */
  invitation: { sent: 'new_user' | 'again'; warning?: string } | null
}

type Scope = { tenantId: string; organizationId: string }

async function ensureTenant(em: EntityManager, env: Readonly<Record<string, string | undefined>>) {
  const ids = configuredOperatorIds(env)
  const configured = Boolean(ids.tenantId && ids.organizationId)
  if (ids.tenantId) {
    const tenant = await em.findOne(Tenant, { id: ids.tenantId })
    const organization = ids.organizationId ? await em.findOne(Organization, { id: ids.organizationId }) : null
    if (tenant && organization) {
      if (organization.tenant.id !== tenant.id) {
        throw new Error('[internal] the configured operator organization belongs to another tenant')
      }
      return { status: 'exists' as const, scope: { tenantId: tenant.id, organizationId: organization.id }, configured }
    }
    if (tenant || organization) {
      throw new Error(
        '[internal] only one of the configured operator tenant and organization exists; fix the configuration',
      )
    }
  }
  const now = new Date()
  const scope = await em.transactional(async (tx): Promise<Scope> => {
    const tenant = tx.create(Tenant, {
      ...(configured && ids.tenantId ? { id: ids.tenantId } : {}),
      name: OPERATOR_TENANT_NAME,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    })
    tx.persist(tenant)
    await tx.flush()
    const organization = tx.create(Organization, {
      ...(configured && ids.organizationId ? { id: ids.organizationId } : {}),
      name: OPERATOR_TENANT_NAME,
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
  // The operator tenant's own key and encryption maps, as the platform gives every tenant (the note, user e-mails).
  if (isTenantDataEncryptionEnabled()) {
    const kms = createKmsService()
    if (kms.isHealthy()) await kms.createTenantDek(scope.tenantId)
    await upsertSetupEncryptionMaps(em, scope.tenantId, scope.organizationId, getDefaultEncryptionMaps(getCliModules()))
  }
  await rebuildHierarchyForTenant(em, scope.tenantId)
  return { status: 'created' as const, scope, configured }
}

/** The `operator` role with exactly the register's and the CRM's features (never a superadmin ACL). */
async function ensureOperatorRole(em: EntityManager, tenantId: string): Promise<Role> {
  await ensureRoles(em, { roleNames: [OPERATOR_ROLE], tenantId })
  const role = await em.findOneOrFail(Role, { tenantId, name: OPERATOR_ROLE, deletedAt: null })
  const acl = await em.findOne(RoleAcl, { role, tenantId, deletedAt: null })
  if (acl) {
    acl.featuresJson = operatorRoleFeatures()
    acl.isSuperAdmin = false
  } else {
    em.persist(
      em.create(RoleAcl, {
        role,
        tenantId,
        featuresJson: operatorRoleFeatures(),
        isSuperAdmin: false,
        createdAt: new Date(),
      }),
    )
  }
  await em.flush()
  return role
}

/**
 * The operator tenant's CRM (operator CRM spec *Proposed Solution* 2 and 8, DD-CR06, Q-CR01; #1444): the upstream
 * `customers` seed (dictionaries, the default pipeline, custom field definitions; each step idempotent), which the
 * platform runs for a tenant made by `setupInitialTenant` but not for this one, and the "Vereino pilots" pipeline with
 * its stages in `locale`, created through the upstream commands and found by name on a later run. A pipeline left
 * without stages by an interrupted run gets them; an existing pipeline's stages are the operator's and stay as they are.
 */
async function ensureOperatorCrm(
  container: AwilixContainer,
  em: EntityManager,
  scope: Scope,
  locale: string,
): Promise<{ pipelineId: string; pipelineCreated: boolean; stagesCreated: number }> {
  const customers = getCliModules().find((entry) => entry.id === 'customers')
  if (!customers?.setup?.seedDefaults) throw new Error('[internal] the customers module is not enabled')
  await customers.setup.seedDefaults({ em, ...scope, container })
  const commandBus = container.resolve<CommandBus>('commandBus')
  const ctx = jobCommandContext(container, scope)
  const pipelines = await findWithDecryption(em, CustomerPipeline, { ...scope }, {}, scope)
  let pipelineId = pipelines.find((pipeline) => pipeline.name === VEREINO_PILOTS_PIPELINE_NAME)?.id ?? null
  const pipelineCreated = !pipelineId
  if (!pipelineId) {
    const { result } = await commandBus.execute<Record<string, unknown>, { pipelineId: string }>(
      'customers.pipelines.create',
      { input: { ...scope, name: VEREINO_PILOTS_PIPELINE_NAME, isDefault: false }, ctx },
    )
    pipelineId = result.pipelineId
  }
  let stagesCreated = 0
  if ((await em.fork().count(CustomerPipelineStage, { ...scope, pipelineId })) === 0) {
    for (const label of vereinoPilotStages(locale)) {
      await commandBus.execute('customers.pipeline-stages.create', { input: { ...scope, pipelineId, label }, ctx })
      stagesCreated += 1
    }
  }
  return { pipelineId, pipelineCreated, stagesCreated }
}

async function findOperatorUser(em: EntityManager, scope: Scope, email: string): Promise<User | null> {
  return findOneWithDecryption(
    em,
    User,
    { tenantId: scope.tenantId, emailHash: { $in: emailHashLookupValues(email) }, deletedAt: null },
    {},
    scope,
  )
}

async function ensureOperatorUser(
  container: AwilixContainer,
  em: EntityManager,
  scope: Scope,
  role: Role,
  options: OperatorInitOptions & { email: string },
): Promise<{ user: User; created: boolean }> {
  const existing = await findOperatorUser(em, scope, options.email)
  if (existing) {
    if ((await em.count(UserRole, { user: existing, role, deletedAt: null })) === 0) {
      em.persist(em.create(UserRole, { user: existing, role, createdAt: new Date() }))
      await em.flush()
    }
    return { user: existing, created: false }
  }
  // The invited user without the platform's e-mail: the platform renders its invitation in the request's locale, and the
  // CLI has none, so the invitation below is sent in `--locale` instead (#999).
  await createAccount(
    {
      email: options.email,
      ...(options.name ? { name: options.name } : {}),
      roles: [OPERATOR_ROLE],
      sendInviteEmail: false,
      // The audit entry of the new privileged account names the shell command that created it (#1051).
      auditActor: OPERATOR_INIT_AUDIT_ACTOR,
    },
    jobCommandContext(container, scope),
  )
  const user = await findOperatorUser(em.fork(), scope, options.email)
  if (!user) throw new Error('[internal] the operator user was not created')
  return { user, created: true }
}

export async function initOperatorScope(
  container: AwilixContainer,
  options: OperatorInitOptions,
  env: Readonly<Record<string, string | undefined>> = process.env,
): Promise<OperatorInitResult> {
  const em = container.resolve<EntityManager>('em').fork()
  const { status, scope, configured } = await ensureTenant(em, env)
  const role = await ensureOperatorRole(em, scope.tenantId)
  const crm = await ensureOperatorCrm(container, em, scope, options.locale)
  let user: OperatorInitResult['user'] = null
  let invitation: OperatorInitResult['invitation'] = null
  if (options.email) {
    const ensured = await ensureOperatorUser(container, em, scope, role, { ...options, email: options.email })
    user = { id: ensured.user.id, created: ensured.created }
    if (ensured.created || !ensured.user.passwordHash) {
      const sent = await sendAccountInvitation(
        container,
        scope,
        ensured.user.id,
        OPERATOR_TENANT_NAME,
        options.locale,
        'operator',
      )
      invitation = { sent: ensured.created ? 'new_user' : 'again', ...(sent.warning ? { warning: sent.warning } : {}) }
    }
  }
  return { status, ...scope, configured, role: OPERATOR_ROLE, crm, user, invitation }
}
