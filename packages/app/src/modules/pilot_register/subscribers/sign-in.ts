// `pilot_register:sign-in` (pilot register spec *Events* → `auth.login.success`, REQ-PR02, DD-PR03; #993): the first
// sign-in of a club administrator of a counted club starts its pilot (the club's "today"). The platform emits the event
// in-process after a successful sign-in; the command checks the grant, the row and the production switch, so every
// other sign-in changes nothing. Repeat-safe.
import { z } from 'zod'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { clubOfUser, runForClub } from '../services/club-events'

export const metadata = {
  event: 'auth.login.success',
  persistent: false,
  id: 'pilot_register:sign-in',
}

const payloadSchema = z.object({ id: z.uuid(), tenantId: z.uuid(), organizationId: z.uuid() })

export default async function handle(payload: unknown): Promise<void> {
  const parsed = payloadSchema.safeParse(payload)
  if (!parsed.success) return
  const container = await createRequestContainer()
  const club = await clubOfUser(container, {
    userId: parsed.data.id,
    tenantId: parsed.data.tenantId,
    organizationId: parsed.data.organizationId,
  })
  if (!club) return
  await runForClub(container, club, 'pilot_register.pilots.capture_start', { userId: parsed.data.id }, { quiet: true })
}
