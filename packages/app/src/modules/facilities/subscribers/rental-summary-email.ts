// `facilities:rental-summary-email` (facilities parity spec REQ-R17, J-R06; DD-46; #286): the renter's summary of a
// rental staff entered — place, slot, amount, payee and account, deadlines, rules and the cancellation link — once per
// rental (dispatch key `facilities:rental:<id>:summary`). Nothing for a rental without an e-mail address.
import { rentalMailHandler } from '../services/request-mail-subscriber'
import { sendTermsMail } from '../services/rental-links'

export const metadata = {
  event: 'facilities.rental.requested',
  persistent: true,
  id: 'facilities:rental-summary-email',
}

// A date of a season series is summarized by the series' one confirmation (`seriesBulk`, DD-SR08; #1243).
export default rentalMailHandler((container, scope, event) =>
  event.seriesBulk ? Promise.resolve(false) : sendTermsMail(container, scope, event.id, { kind: 'summary' }),
)
