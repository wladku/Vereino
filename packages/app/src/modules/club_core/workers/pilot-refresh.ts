// `club_core:pilot-refresh` (pilot club refresh spec phase 3, PF-REQ-12; Q-PF07 approved by the owner on #1608,
// 2026-12-14): the nightly refresh of the staging pilot clubs listed in `VEREINO_PILOT_REFRESH_SLUGS`, started at 04:00
// Europe/Warsaw by its system-scope schedule (`services/pilot-refresh-nightly.ts`). The payload carries no scope and is
// not read: the clubs come only from the variable and the slug lookup. Never throws into the queue.
import type { WorkerMeta } from '@open-mercato/queue'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { PILOT_REFRESH_QUEUE, PILOT_REFRESH_WORKER } from '../lib/pilot-seed/nightly'
import { runNightlyPilotRefresh } from '../services/pilot-refresh-nightly'

export const metadata: WorkerMeta = {
  queue: PILOT_REFRESH_QUEUE,
  id: PILOT_REFRESH_WORKER,
  concurrency: 1,
}

export default async function handle(): Promise<void> {
  await runNightlyPilotRefresh(await createRequestContainer(), process.env)
}
