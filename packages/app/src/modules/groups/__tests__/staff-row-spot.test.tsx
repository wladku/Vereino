/**
 * @jest-environment jsdom
 */
// The staff-row spots of the group pages (#1599): a widget registered for `vereino:club:group:staff-row` (club group
// page) or `vereino:backend:group:staff-row` (backend Roster tab) receives `{ groupId, personId, role }` once per staff
// row through the shared `StaffRowSpot` both pages render per row; a participant row gets none, and with no widget
// registered the spot renders nothing.
import { afterEach, describe, expect, it } from '@jest/globals'
import * as React from 'react'
import { act, cleanup, render } from '@testing-library/react'
import {
  invalidateInjectionWidgetCache,
  registerCoreInjectionTables,
  registerCoreInjectionWidgets,
} from '@open-mercato/shared/modules/widgets/injection-loader'
import { StaffRowSpot } from '../components/StaffRowSpot'
import {
  BACKEND_GROUP_STAFF_ROW_SPOT,
  CLUB_GROUP_STAFF_ROW_SPOT,
  type StaffRowSpotContext,
} from '../lib/staff-row-spots'

const GROUP_ID = 'group-1'
const ROWS = [
  { id: 'm-1', personId: 'coach-1', role: 'coach' },
  { id: 'm-2', personId: 'assistant-1', role: 'assistant' },
  { id: 'm-3', personId: 'child-1', role: 'participant' },
  { id: 'm-4', personId: 'child-2', role: 'participant' },
  { id: 'm-5', personId: null, role: 'coach' },
]

type Received = StaffRowSpotContext & { spotId: string }

/** Registers one test widget per spot that records every context it renders with. */
function registerTestWidget(received: Received[]) {
  const widgetFor = (spotId: string) => ({
    metadata: { id: `test.injection.${spotId}`, title: 'Test staff widget' },
    Widget: ({ context }: { context: StaffRowSpotContext }) => {
      React.useEffect(() => {
        received.push({ spotId, groupId: context.groupId, personId: context.personId, role: context.role })
      }, [context.groupId, context.personId, context.role])
      return <span data-testid="test-staff-widget">{context.personId}</span>
    },
  })
  const spots = [CLUB_GROUP_STAFF_ROW_SPOT, BACKEND_GROUP_STAFF_ROW_SPOT]
  const entries = spots.map((spotId) => ({
    moduleId: 'test',
    key: `test:${spotId}`,
    source: 'app' as const,
    loader: () => Promise.resolve(widgetFor(spotId)),
  }))
  registerCoreInjectionWidgets(entries)
  registerCoreInjectionTables([
    {
      moduleId: 'test',
      table: Object.fromEntries(spots.map((spotId) => [spotId, [{ widgetId: `test.injection.${spotId}` }]])),
    },
  ])
  invalidateInjectionWidgetCache()
}

function clearRegistry() {
  registerCoreInjectionWidgets([])
  registerCoreInjectionTables([])
  invalidateInjectionWidgetCache()
}

async function renderRoster(spotId: string) {
  const view = render(
    <ul>
      {ROWS.map((row) => (
        <li key={row.id} data-testid="row">
          <StaffRowSpot spotId={spotId} groupId={GROUP_ID} row={row} />
        </li>
      ))}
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
})

describe('StaffRowSpot (#1599)', () => {
  it.each([CLUB_GROUP_STAFF_ROW_SPOT, BACKEND_GROUP_STAFF_ROW_SPOT])(
    'gives a registered widget the context once per staff row on %s',
    async (spotId) => {
      const received: Received[] = []
      registerTestWidget(received)
      const view = await renderRoster(spotId)
      expect(received).toEqual([
        { spotId, groupId: GROUP_ID, personId: 'coach-1', role: 'coach' },
        { spotId, groupId: GROUP_ID, personId: 'assistant-1', role: 'assistant' },
      ])
      expect(view.getAllByTestId('test-staff-widget').map((node) => node.textContent)).toEqual([
        'coach-1',
        'assistant-1',
      ])
    },
  )

  it.each([CLUB_GROUP_STAFF_ROW_SPOT, BACKEND_GROUP_STAFF_ROW_SPOT])(
    'renders nothing on %s while no widget is registered',
    async (spotId) => {
      clearRegistry()
      const view = await renderRoster(spotId)
      for (const row of view.getAllByTestId('row')) expect(row.innerHTML).toBe('')
    },
  )
})
