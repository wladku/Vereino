import { describe, expect, it, jest } from '@jest/globals'
import { createClubCoreClubList } from '../club-list'

// The isolation of the club list (#1537, D-063 point 2): a caller in a club's tenant — any club role, a club job or
// subscriber — is refused before anything is listed; a shell caller and a tenant that holds no club (the library or
// operator tenant) get every live club. The SQL is stubbed: `execute` answers the tenant check and the listing.

const throwError = jest.fn((code: string) => Promise.reject(Object.assign(new Error(code), { code })))
jest.mock('../../api/errors', () => ({ clubCoreErrors: { throw: (code: string) => throwError(code) } }))

const CLUB_TENANT = '11111111-1111-4111-8111-111111111111'
const OPERATOR_TENANT = '22222222-2222-4222-8222-222222222222'
const ROWS = [
  { id: 's-a', tenant_id: CLUB_TENANT, organization_id: 'o-a', public_slug: 'club-a' },
  { id: 's-b', tenant_id: '33333333-3333-4333-8333-333333333333', organization_id: 'o-b', public_slug: null },
]

/** An EntityManager whose settings table holds `ROWS`: the tenant check finds a row for a club's tenant only. */
function stubEm() {
  const execute = jest.fn((sql: string, params?: unknown[]) =>
    Promise.resolve(
      sql.includes('where tenant_id = ?') ? ROWS.filter((row) => row.tenant_id === params?.[0]).slice(0, 1) : ROWS,
    ),
  )
  return { em: { execute } as never, execute }
}

describe('clubCoreClubList.listClubs', () => {
  it('lists every live club for a shell caller without a tenant check', async () => {
    const { em, execute } = stubEm()
    await expect(createClubCoreClubList(() => em).listClubs({ kind: 'shell' })).resolves.toEqual([
      { tenantId: CLUB_TENANT, organizationId: 'o-a', slug: 'club-a', settingsId: 's-a' },
      { tenantId: ROWS[1].tenant_id, organizationId: 'o-b', slug: null, settingsId: 's-b' },
    ])
    expect(execute).toHaveBeenCalledTimes(1)
    expect(execute.mock.calls[0][0]).toContain('deleted_at is null')
  })

  it('lists every live club for a tenant that holds no club', async () => {
    const { em, execute } = stubEm()
    const clubs = await createClubCoreClubList(() => em).listClubs({ kind: 'tenant', tenantId: OPERATOR_TENANT })
    expect(clubs).toHaveLength(2)
    expect(execute.mock.calls[0][1]).toEqual([OPERATOR_TENANT])
  })

  it('refuses a caller in a club tenant before listing anything', async () => {
    const { em, execute } = stubEm()
    await expect(
      createClubCoreClubList(() => em).listClubs({ kind: 'tenant', tenantId: CLUB_TENANT }),
    ).rejects.toMatchObject({ code: 'club_list_refused' })
    expect(execute).toHaveBeenCalledTimes(1)
    expect(execute.mock.calls[0][0]).toContain('where tenant_id = ?')
  })

  it('refuses a malformed or missing caller without touching the database', async () => {
    const { em, execute } = stubEm()
    const list = createClubCoreClubList(() => em)
    await expect(list.listClubs(undefined)).rejects.toMatchObject({ code: 'club_list_refused' })
    await expect(list.listClubs({ kind: 'tenant', tenantId: '' })).rejects.toMatchObject({ code: 'club_list_refused' })
    expect(execute).not.toHaveBeenCalled()
  })
})
