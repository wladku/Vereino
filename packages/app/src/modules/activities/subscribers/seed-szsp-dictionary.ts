// `activities:seed-szsp-dictionary` (SZSP copy view spec phase 2; owner decision on #1021, 2026-12-02; *Events* row
// `club_core.settings.updated`): after any change of the club settings, while the club holds a PZPN certification
// level, a club without an SZSP event type dictionary gets the provisional default. Reading the current level (not the
// transition) makes a retry or an undo safe; turning the level off keeps the dictionary, so it is back unchanged when
// the club turns certification on again. Persistent and idempotent.
import { z } from 'zod'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { seedSzspDictionaryIfCertified } from '../services/szsp-dictionary'

export const metadata = {
  event: 'club_core.settings.updated',
  persistent: true,
  id: 'activities:seed-szsp-dictionary',
}

const payloadSchema = z.object({ tenantId: z.uuid(), organizationId: z.uuid() }).loose()

type SubscriberContext = { tenantId?: string | null; organizationId?: string | null }

export default async function handle(payload: unknown, ctx: SubscriberContext): Promise<void> {
  const parsed = payloadSchema.safeParse(payload)
  const tenantId = ctx.tenantId ?? (parsed.success ? parsed.data.tenantId : null)
  const organizationId = ctx.organizationId ?? (parsed.success ? parsed.data.organizationId : null)
  if (!tenantId || !organizationId) return
  await seedSzspDictionaryIfCertified(await createRequestContainer(), { tenantId, organizationId })
}
