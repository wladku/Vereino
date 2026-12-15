// `activities:reregister-schedule` (foundation II *Events* row `club_core.settings.updated`): the generator's, the
// reminders', the absence notices' daily job's (#1421) and the monthly coach summary's (#1583) crons run in the club's time zone, so a settings change re-registers them (an upsert on the stable id; a
// no-op when the zone did not change). Persistent, so a failed registration is retried by the queue.
import { z } from 'zod'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import {
  registerAbsenceNoticesDailySchedule,
  registerGenerateSchedule,
  registerMonthlyCoachSummarySchedule,
  registerRemindersSchedule,
} from '../services/club-setup'

export const metadata = {
  event: 'club_core.settings.updated',
  persistent: true,
  id: 'activities:reregister-schedule',
}

const payloadSchema = z.object({ tenantId: z.uuid(), organizationId: z.uuid() })

type SubscriberContext = { tenantId?: string | null; organizationId?: string | null }

export default async function handle(payload: unknown, ctx: SubscriberContext): Promise<void> {
  const parsed = payloadSchema.safeParse(payload)
  if (!parsed.success) return
  // The emitter's trusted scope wins over the payload's (the payload only repeats it).
  const scope = {
    tenantId: ctx.tenantId ?? parsed.data.tenantId,
    organizationId: ctx.organizationId ?? parsed.data.organizationId,
  }
  const container = await createRequestContainer()
  await registerGenerateSchedule(container, scope)
  await registerRemindersSchedule(container, scope)
  await registerAbsenceNoticesDailySchedule(container, scope)
  await registerMonthlyCoachSummarySchedule(container, scope)
}
