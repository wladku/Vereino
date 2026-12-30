'use client'
// The per-charge injection spot `vereino:club:payments:charge` of `/club/payments` (#2122): rendered once per charge
// (a card still to pay and a row of the paid history) with the context `{ chargeId, groupId }`, ids only. The spot
// renders nothing (no DOM, no request) while no widget is registered, and its wrapper is hidden while empty, so the
// page looks as before. A widget that throws is caught here: the charge, the list and the pay button stay.
import * as React from 'react'
import { InjectionSpot } from '@open-mercato/ui/backend/injection/InjectionSpot'
import { CLUB_PAYMENTS_CHARGE_SPOT, chargeSpotContext } from '../../lib/charge-spot'

/**
 * Keeps a failing widget from taking the payments page down with it; it renders nothing in the widget's place (React
 * itself reports the error).
 */
export class ChargeSpotBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true }
  }

  render(): React.ReactNode {
    return this.state.failed ? null : this.props.children
  }
}

export function ChargeSpot({
  charge,
  className,
}: {
  charge: { id: string; groupId?: string | null }
  className?: string
}) {
  const { id, groupId } = charge
  const context = React.useMemo(() => chargeSpotContext({ id, groupId }), [id, groupId])
  return (
    <div className={`empty:hidden ${className ?? ''}`.trim()} data-testid="club-charge-spot">
      <ChargeSpotBoundary>
        <InjectionSpot spotId={CLUB_PAYMENTS_CHARGE_SPOT} context={context} />
      </ChargeSpotBoundary>
    </div>
  )
}
