// `pilot_register:daily` (pilot register spec *Proposed Solution* 5, J-PR03; #994): for one club, stores the previous
// month's count of active players and its tier when that snapshot is missing (`pilot_register.pilots.record_snapshot`).
// The club job sweep hands the handler a trusted club scope only; the register row is read in the operator scope and
// narrowed to that club. Without the operator scope it logs `configuration_missing` and does nothing; a failure of
// `groups` throws, so the engine records the job's problem and retries.
import type { WorkerMeta } from '@open-mercato/queue'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { clubJobWorker, type TrustedScope } from '@/modules/foundation'
import { PILOT_REGISTER_DAILY_JOB } from '../lib/club-jobs'
import { runForClub } from '../services/club-events'

export const metadata: WorkerMeta = {
  queue: 'pilot_register-daily',
  id: PILOT_REGISTER_DAILY_JOB,
  concurrency: 1,
}

async function handle(scope: TrustedScope): Promise<void> {
  const container = await createRequestContainer()
  await runForClub(container, scope, 'pilot_register.pilots.record_snapshot')
}

export default clubJobWorker(PILOT_REGISTER_DAILY_JOB, handle)
