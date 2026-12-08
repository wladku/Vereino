// `facilities:rental-series-cancelled-email` (season rentals spec REQ-SR03, DD-SR08; #1243): the renter's one e-mail
// for a "cancel from date" of a season series, listing the dates it cancelled — each free or late — once per action
// (dispatch key `facilities:rental_series:<id>:cancelled:<cancelId>`). Nothing for a series without an e-mail address.
import { z } from 'zod'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { sendSeriesCancelledMail } from '../services/rental-series-mail'

export const metadata = {
  event: 'facilities.rental_series.cancelled',
  persistent: true,
  id: 'facilities:rental-series-cancelled-email',
}

const payloadSchema = z.object({
  id: z.uuid(),
  tenantId: z.uuid(),
  organizationId: z.uuid(),
  cancelId: z.uuid(),
  rentalIds: z.array(z.uuid()).max(200),
})

type SubscriberContext = { tenantId?: string | null; organizationId?: string | null }

export default async function handle(payload: unknown, ctx: SubscriberContext): Promise<void> {
  const parsed = payloadSchema.safeParse(payload)
  if (!parsed.success) return
  const scope = {
    tenantId: ctx.tenantId ?? parsed.data.tenantId,
    organizationId: ctx.organizationId ?? parsed.data.organizationId,
  }
  await sendSeriesCancelledMail(
    await createRequestContainer(),
    scope,
    parsed.data.id,
    parsed.data.cancelId,
    parsed.data.rentalIds,
  )
}
