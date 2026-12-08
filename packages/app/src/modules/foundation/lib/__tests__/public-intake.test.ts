import { describe, expect, it, jest } from '@jest/globals'
import {
  PUBLIC_INTAKE_SERVICE,
  assertClubTakesPublicData,
  type PublicIntakeContainer,
  type PublicIntakeGuard,
  type PublicIntakeScope,
} from '../public-intake'

// #1233 (security report M-2): the shared check of the sessionless public intakes.
const SCOPE = { tenantId: 't-1', organizationId: 'o-1' }

function containerWith(guard: PublicIntakeGuard | null): PublicIntakeContainer & { resolved: string[] } {
  const resolved: string[] = []
  return {
    resolved,
    hasRegistration: (name) => guard !== null && name === PUBLIC_INTAKE_SERVICE,
    resolve(name: string): unknown {
      resolved.push(name)
      return guard
    },
  }
}

describe('assertClubTakesPublicData', () => {
  it('names the service pilot_register registers', () => {
    expect(PUBLIC_INTAKE_SERVICE).toBe('pilotRegisterPublicIntake')
  })

  it('refuses nothing and resolves nothing without the service (switch off)', async () => {
    const container = containerWith(null)
    await expect(assertClubTakesPublicData(container, SCOPE)).resolves.toBeUndefined()
    expect(container.resolved).toEqual([])
  })

  it('asks the service about the narrowed club and lets an open club through', async () => {
    const assertOpen = jest.fn<(scope: PublicIntakeScope) => Promise<void>>(() => Promise.resolve())
    const container = containerWith({ assertOpen })
    await expect(assertClubTakesPublicData(container, SCOPE)).resolves.toBeUndefined()
    expect(assertOpen).toHaveBeenCalledWith(SCOPE)
  })

  it('passes the refusal of a restricted club on', async () => {
    const refusal = new Error('club_unavailable')
    const container = containerWith({ assertOpen: async () => Promise.reject(refusal) })
    await expect(assertClubTakesPublicData(container, SCOPE)).rejects.toBe(refusal)
  })
})
