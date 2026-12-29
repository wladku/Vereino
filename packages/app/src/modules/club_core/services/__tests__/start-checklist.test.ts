import { describe, expect, it, jest } from '@jest/globals'
import { CLUB_START_STEPS } from '@vereino/core'
import { readClubStartChecklist } from '../start-checklist'

// TEST-CS06 of the club start checklist spec (#1843), as a unit test of the service with a fake container: the
// integration harness has no hook that overrides a DI token in the running app (spec *Integration Coverage*). A
// throwing or slow contributor gives only its own lines `unknown` and the answer still comes; a module without a
// contributor is left out; a foreign key is dropped; each contributor gets its own fork and only the trusted scope.

const SCOPE = { tenantId: 't-1', organizationId: 'o-1' }

function fakeContainer(registrations: Record<string, unknown>) {
  const fork = jest.fn(() => ({ forked: true }))
  const container = {
    hasRegistration: (token: string) => token in registrations,
    resolve: (token: string) => (token === 'em' ? { fork } : registrations[token]),
  }
  return { container: container as never, fork }
}

const clubCore = {
  steps: jest.fn<(em: unknown, scope: unknown) => Promise<Record<string, { done: boolean }>>>(() =>
    Promise.resolve({ settings: { done: true }, structure: { done: false }, club_page: { done: true } }),
  ),
}

describe('readClubStartChecklist', () => {
  it('shows a throwing contributor as unknown on its own lines only (TEST-CS06, AC-CS07)', async () => {
    const { container, fork } = fakeContainer({
      'clubStartSteps.club_core': clubCore,
      'clubStartSteps.groups': {
        steps: () => Promise.reject(new Error('groups is down')),
      },
    })
    const result = await readClubStartChecklist(container, { ...SCOPE, extra: 'ignored' } as never)
    expect(result.items.map((item) => [item.key, item.state])).toEqual([
      ['settings', 'done'],
      ['structure', 'open'],
      ['season', 'unknown'],
      ['groups', 'unknown'],
      ['club_page', 'done'],
    ])
    expect(result).toMatchObject({ requiredDone: 2, requiredTotal: 5, complete: false })
    expect(fork).toHaveBeenCalledTimes(2)
    expect(clubCore.steps).toHaveBeenCalledWith({ forked: true }, SCOPE)
  })

  it('a failing people contributor leaves the other lines intact (phase 2 exit gate, #1844)', async () => {
    const { container } = fakeContainer({
      'clubStartSteps.club_core': clubCore,
      'clubStartSteps.groups': {
        steps: () => Promise.resolve({ season: { done: true }, groups: { done: true } }),
      },
      'clubStartSteps.people': { steps: () => Promise.reject(new Error('people is down')) },
    })
    const result = await readClubStartChecklist(container, SCOPE)
    expect(result.items.map((item) => [item.key, item.state])).toEqual([
      ['settings', 'done'],
      ['structure', 'open'],
      ['season', 'done'],
      ['groups', 'done'],
      ['families', 'unknown'],
      ['families_invited', 'unknown'],
      ['coaches', 'unknown'],
      ['club_page', 'done'],
      ['first_coach_sign_in', 'unknown'],
    ])
    expect(result).toMatchObject({ requiredDone: 4, requiredTotal: 8, complete: false })
  })

  it('shows twelve lines with payments on and folds while the optional ones are open; ten without (#1845, #1936, #2096, AC-CS04)', async () => {
    const required = {
      'clubStartSteps.club_core': {
        steps: () =>
          Promise.resolve({ settings: { done: true }, structure: { done: true }, club_page: { done: true } }),
      },
      'clubStartSteps.groups': {
        steps: () => Promise.resolve({ season: { done: true }, groups: { done: true } }),
      },
      'clubStartSteps.activities': { steps: () => Promise.resolve({ schedule: { done: true } }) },
      'clubStartSteps.people': {
        steps: () =>
          Promise.resolve({
            families: { done: true },
            families_invited: { done: false },
            coaches: { done: true },
            first_coach_sign_in: { done: true },
          }),
      },
    }
    const withPayments = fakeContainer({
      ...required,
      'clubStartSteps.payments': {
        steps: () => Promise.resolve({ fees: { done: false }, online_payment: { done: false } }),
      },
    })
    const on = await readClubStartChecklist(withPayments.container, SCOPE)
    expect(on.items.map((item) => item.key)).toEqual(CLUB_START_STEPS.map((step) => step.key))
    expect(on.items.filter((item) => !item.required).map((item) => [item.key, item.state])).toEqual([
      ['families_invited', 'open'],
      ['fees', 'open'],
      ['online_payment', 'open'],
    ])
    expect(on).toMatchObject({ requiredDone: 9, requiredTotal: 9, complete: true })

    const off = await readClubStartChecklist(fakeContainer(required).container, SCOPE)
    expect(off.items).toHaveLength(10)
    expect(off.items.some((item) => item.module === 'payments')).toBe(false)
    expect(off).toMatchObject({ requiredDone: 9, requiredTotal: 9, complete: true })
  })

  it('folds to complete when every registered required step is done, with a slow module timed out', async () => {
    const allDone = {
      steps: () => Promise.resolve({ settings: { done: true }, structure: { done: true }, club_page: { done: true } }),
    }
    const { container } = fakeContainer({ 'clubStartSteps.club_core': allDone })
    await expect(readClubStartChecklist(container, SCOPE)).resolves.toMatchObject({
      requiredDone: 3,
      requiredTotal: 3,
      complete: true,
    })
    const slow = fakeContainer({
      'clubStartSteps.club_core': allDone,
      'clubStartSteps.groups': { steps: () => new Promise(() => undefined) },
    })
    const timedOut = await readClubStartChecklist(slow.container, SCOPE, { timeoutMs: 5 })
    expect(timedOut.items.filter((item) => item.state === 'unknown').map((item) => item.key)).toEqual([
      'season',
      'groups',
    ])
    expect(timedOut.complete).toBe(false)
  })

  it('drops a key the module does not own and folds a test-only catalogue entry (AC-CS03)', async () => {
    const catalogue = [
      ...CLUB_START_STEPS,
      {
        key: 'test_only_step',
        module: 'groups',
        position: 4.5,
        required: false,
        href: '/backend/x',
        labelKey: 'x',
        hintKey: 'y',
      },
    ] as never
    const { container } = fakeContainer({
      'clubStartSteps.groups': {
        steps: () =>
          Promise.resolve({
            season: { done: true },
            groups: { done: true },
            settings: { done: true },
            test_only_step: { done: false },
          }),
      },
    })
    const result = await readClubStartChecklist(container, SCOPE, { catalogue })
    expect(result.items.map((item) => [item.key, item.state])).toEqual([
      ['season', 'done'],
      ['groups', 'done'],
      ['test_only_step', 'open'],
    ])
    expect(result.complete).toBe(true)
  })
})
