// `facilities:rental-cancelled-email` (facilities parity spec REQ-R17; DD-46; #286): the renter's e-mail when a
// rental is cancelled — free, late (the payment forfeited) or unpaid after the payment deadline — by staff, by the
// renter's link or by the lifecycle job, once per rental and status (dispatch key `facilities:rental:<id>:<status>`).
import { rentalMailHandler } from '../services/request-mail-subscriber'
import { sendCancelledMail } from '../services/rental-links'

export const metadata = {
  event: 'facilities.rental.cancelled',
  persistent: true,
  id: 'facilities:rental-cancelled-email',
}

// A "cancel from date" of a season series sends one e-mail for all its dates (`seriesBulk`, DD-SR08; #1243).
export default rentalMailHandler((container, scope, event) =>
  event.seriesBulk ? Promise.resolve(false) : sendCancelledMail(container, scope, event.id),
)
