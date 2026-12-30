// Self-contained tenant fixture for Vereino integration tests (engineering standards S13.3, S13.9):
// every test creates its own tenant, organization, role and user through the API and removes them
// in `finally`, so no test relies on seed or demo data.
import { randomUUID } from 'node:crypto'
import type { APIRequestContext } from '@playwright/test'
import { apiRequest } from '@open-mercato/core/helpers/integration/api'
import { getAuthToken } from './auth'
import {
  createOrganizationFixture,
  createRoleFixture,
  createUserFixture,
  deleteOrganizationIfExists,
  deleteRoleIfExists,
  deleteUserIfExists,
} from '@open-mercato/core/helpers/integration/authFixtures'
import { expectId, readJsonSafe } from '@open-mercato/core/helpers/integration/generalFixtures'
import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { createKmsService } from '@open-mercato/shared/lib/encryption/kms'
import { isTenantDataEncryptionEnabled } from '@open-mercato/shared/lib/encryption/toggles'

export type IsolatedTenant = {
  tenantId: string
  organizationId: string
  roleId: string
  userId: string
  email: string
  password: string
  cleanup: () => Promise<void>
}

function uniqueSuffix(): string {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

async function createTenant(request: APIRequestContext, token: string, name: string): Promise<string> {
  const response = await apiRequest(request, 'POST', '/api/directory/tenants', { token, data: { name } })
  const body = await readJsonSafe<{ id?: string }>(response)
  if (response.status() !== 201)
    throw new Error(`[internal] POST /api/directory/tenants returned ${String(response.status())}`)
  return expectId(body?.id, 'Tenant creation response should include id')
}

/**
 * A tenant under an id fixed before the run (#2129): the platform's `POST /api/directory/tenants` always draws its own
 * id, so the row is written directly, with the data-encryption key the platform gives every new tenant (as
 * `training library-init` does). A row left soft-deleted by an earlier attempt of the same run (a retry) is revived; its
 * key is kept.
 */
async function createTenantWithId(tenantId: string, name: string): Promise<string> {
  await withClient((client) =>
    client.query(
      `insert into tenants (id, name, is_active, created_at, updated_at) values ($1, $2, true, now(), now())
       on conflict (id) do update set name = excluded.name, is_active = true, deleted_at = null, updated_at = now()`,
      [tenantId, name],
    ),
  )
  if (isTenantDataEncryptionEnabled()) {
    const kms = createKmsService()
    if (kms.isHealthy() && !(await kms.getTenantDek(tenantId))) await kms.createTenantDek(tenantId)
  }
  return tenantId
}

async function deleteTenantIfExists(request: APIRequestContext, token: string, tenantId: string | null): Promise<void> {
  if (!tenantId) return
  await apiRequest(request, 'DELETE', '/api/directory/tenants', { token, data: { id: tenantId } }).catch(
    () => undefined,
  )
}

// Creates a tenant with one organization and one user. Uses the superadmin account that the
// ephemeral integration runner seeds; the created user's own credentials are returned for the test. With `tenantId`
// the tenant gets that id instead of a random one (#2129).
export async function createIsolatedTenant(
  request: APIRequestContext,
  label: string,
  options: { tenantId?: string } = {},
): Promise<IsolatedTenant> {
  const superadminToken = await getAuthToken(request, 'superadmin')
  const suffix = uniqueSuffix()
  // Not built from `suffix`: the e-mail carries it, and the password check refuses a password made of the user's own
  // address (#779, `password_context_word`).
  const password = `Vereino-${randomUUID()}-Aa1!`
  const email = `${label}-${suffix}@example.org`
  let tenantId: string | null = null
  let organizationId: string | null = null
  let roleId: string | null = null
  let userId: string | null = null

  const cleanup = async (): Promise<void> => {
    await deleteUserIfExists(request, superadminToken, userId)
    await deleteRoleIfExists(request, superadminToken, roleId)
    await deleteOrganizationIfExists(request, superadminToken, organizationId)
    await deleteTenantIfExists(request, superadminToken, tenantId)
  }

  try {
    const name = `Vereino IT ${label} ${suffix}`
    tenantId = options.tenantId
      ? await createTenantWithId(options.tenantId, name)
      : await createTenant(request, superadminToken, name)
    organizationId = await createOrganizationFixture(request, superadminToken, {
      name: `Vereino IT club ${suffix}`,
      tenantId,
    })
    roleId = await createRoleFixture(request, superadminToken, { name: `vereino-it-${suffix}`, tenantId })
    userId = await createUserFixture(request, superadminToken, {
      email,
      password,
      organizationId,
      roles: [roleId],
    })
  } catch (error) {
    await cleanup()
    throw error
  }

  return { tenantId, organizationId, roleId, userId, email, password, cleanup }
}
