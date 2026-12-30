/**
 * @jest-environment jsdom
 */
// The per-charge spot of `/club/payments` (#2122): a widget registered for `vereino:club:payments:charge` receives
// `{ chargeId, groupId }` (ids only) once per charge through `ChargeSpot`; with no widget registered the spot leaves
// nothing in the DOM but its empty wrapper, which `empty:hidden` hides; a widget that throws leaves the list standing.
import { afterEach, describe, expect, it, jest } from '@jest/globals'
import * as React from 'react'
import { act, cleanup, render } from '@testing-library/react'
import {
  invalidateInjectionWidgetCache,
  registerCoreInjectionTables,
  registerCoreInjectionWidgets,
} from '@open-mercato/shared/modules/widgets/injection-loader'
import { ChargeSpot } from '../components/club/ChargeSpot'
import { CLUB_PAYMENTS_CHARGE_SPOT, type ChargeSpotContext } from '../lib/charge-spot'

const CHARGES = [
  { id: 'charge-1', groupId: 'group-1', description: 'Fee', amountDue: 12000 },
  { id: 'charge-2', groupId: null, description: 'Shirt', amountDue: 5000 },
  { id: 'charge-3', description: 'Old read without the field', amountDue: 3000 },
]

function registerWidget(Widget: React.ComponentType<{ context: ChargeSpotContext }>) {
  registerCoreInjectionWidgets([
    {
      moduleId: 'test',
      key: 'test:charge-note',
      source: 'app' as const,
      loader: () => Promise.resolve({ metadata: { id: 'test.injection.charge-note', title: 'Test note' }, Widget }),
    },
  ])
  registerCoreInjectionTables([
    { moduleId: 'test', table: { [CLUB_PAYMENTS_CHARGE_SPOT]: [{ widgetId: 'test.injection.charge-note' }] } },
  ])
  invalidateInjectionWidgetCache()
}

function clearRegistry() {
  registerCoreInjectionWidgets([])
  registerCoreInjectionTables([])
  invalidateInjectionWidgetCache()
}

async function renderList() {
  const view = render(
    <ul>
      {CHARGES.map((charge) => (
        <li key={charge.id} data-testid="charge">
          <span data-testid="charge-title">{charge.description}</span>
          <ChargeSpot charge={charge} className="pl-12" />
        </li>
      ))}
      <li>
        <button type="button" data-testid="pay">
          Pay
        </button>
      </li>
    </ul>,
  )
  // The spot loads its widgets asynchronously; let the loader's promises settle.
  for (let i = 0; i < 5; i += 1) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0))
    })
  }
  return view
}

afterEach(() => {
  cleanup()
  clearRegistry()
  jest.restoreAllMocks()
})

describe('ChargeSpot (#2122)', () => {
  it('gives a registered widget only the charge id and the group id, once per charge', async () => {
    const received: unknown[] = []
    registerWidget(({ context }) => {
      React.useEffect(() => {
        // The platform adds its own `sharedState` to every widget's context; the spot's own part is the rest.
        const { chargeId, groupId, ...rest } = context as ChargeSpotContext & { sharedState?: unknown }
        received.push({ chargeId, groupId, extra: Object.keys(rest) })
      }, [context])
      return <span data-testid="test-note">{context.chargeId}</span>
    })
    const view = await renderList()
    // Nothing but the two ids and the platform's own `sharedState`: no name, no amount.
    expect(received).toEqual([
      { chargeId: 'charge-1', groupId: 'group-1', extra: ['sharedState'] },
      { chargeId: 'charge-2', groupId: null, extra: ['sharedState'] },
      { chargeId: 'charge-3', groupId: null, extra: ['sharedState'] },
    ])
    expect(view.getAllByTestId('test-note').map((node) => node.textContent)).toEqual([
      'charge-1',
      'charge-2',
      'charge-3',
    ])
    for (const spot of view.getAllByTestId('club-charge-spot')) expect(spot.className).toBe('empty:hidden pl-12')
  })

  it('leaves only an empty, hidden wrapper while no widget is registered', async () => {
    clearRegistry()
    const view = await renderList()
    const spots = view.getAllByTestId('club-charge-spot')
    expect(spots).toHaveLength(3)
    for (const spot of spots) {
      expect(spot.childNodes).toHaveLength(0)
      expect(spot.matches(':empty')).toBe(true)
      expect(spot.className).toContain('empty:hidden')
    }
    expect(view.getAllByTestId('charge-title')).toHaveLength(3)
  })

  it('keeps the list and the pay button when a widget throws', async () => {
    // React reports the caught error on the console; keep the test output quiet.
    jest.spyOn(console, 'error').mockImplementation(() => undefined)
    registerWidget(() => {
      throw new Error('widget failed')
    })
    const view = await renderList()
    expect(view.getAllByTestId('charge-title').map((node) => node.textContent)).toEqual([
      'Fee',
      'Shirt',
      'Old read without the field',
    ])
    expect(view.getByTestId('pay')).toBeTruthy()
    for (const spot of view.getAllByTestId('club-charge-spot')) expect(spot.childNodes).toHaveLength(0)
  })

  it('renders without an extra class', () => {
    clearRegistry()
    const view = render(<ChargeSpot charge={{ id: 'charge-9' }} />)
    expect(view.getByTestId('club-charge-spot').className).toBe('empty:hidden')
  })
})
