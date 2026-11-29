// `lifts:consent-withdrawn` (parent lifts spec REQ-LF02, *Events* row `people.persons.self_consent_withdrawn`; #922):
// a person who withdrew `joinLifts` leaves lifts — their open offers are withdrawn (the requests on them go back to
// their guardians) and their own future requests and lifts are closed, with a notice to the other side. Persistent and
// repeat-safe (a redelivered event finds nothing open).
import { z } from 'zod'
import type { CommandBus } from '@open-mercato/shared/lib/commands'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { jobCommandContext } from '@/modules/foundation'

export const metadata = {
  event: 'people.persons.self_consent_withdrawn',
  persistent: true,
  id: 'lifts:consent-withdrawn',
}

const payloadSchema = z.object({ personId: z.uuid(), kind: z.string(), tenantId: z.uuid(), organizationId: z.uuid() })

type SubscriberContext = { tenantId?: string | null; organizationId?: string | null }

export default async function handle(payload: unknown, ctx: SubscriberContext): Promise<void> {
  const parsed = payloadSchema.safeParse(payload)
  if (!parsed.success || parsed.data.kind !== 'joinLifts') return
  const container = await createRequestContainer()
  const scope = {
    tenantId: ctx.tenantId ?? parsed.data.tenantId,
    organizationId: ctx.organizationId ?? parsed.data.organizationId,
  }
  await container.resolve<CommandBus>('commandBus').execute('lifts.participation.end', {
    input: { personId: parsed.data.personId },
    ctx: jobCommandContext(container, scope),
  })
}
