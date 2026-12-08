// `facilities:rental-series-confirmed-email` (season rentals spec REQ-SR05, DD-SR08; #1243): the renter's one
// confirmation of a season series — every date with its amount and its own cancellation link — once per series
// (dispatch key `facilities:rental_series:<id>:confirmed`). Nothing for a series without an e-mail address.
import { z } from 'zod'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { sendSeriesConfirmedMail } from '../services/rental-series-mail'

export const metadata = {
  event: 'facilities.rental_series.created',
  persistent: true,
  id: 'facilities:rental-series-confirmed-email',
}

const payloadSchema = z.object({ id: z.uuid(), tenantId: z.uuid(), organizationId: z.uuid() })

type SubscriberContext = { tenantId?: string | null; organizationId?: string | null }

export default async function handle(payload: unknown, ctx: SubscriberContext): Promise<void> {
  const parsed = payloadSchema.safeParse(payload)
  if (!parsed.success) return
  const scope = {
    tenantId: ctx.tenantId ?? parsed.data.tenantId,
    organizationId: ctx.organizationId ?? parsed.data.organizationId,
  }
  await sendSeriesConfirmedMail(await createRequestContainer(), scope, parsed.data.id)
}
