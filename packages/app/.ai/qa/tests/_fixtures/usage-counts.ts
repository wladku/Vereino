import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { APP_ROOT } from './club'
import { addDays, CLUB_ZONE, zoneInstant } from './activities'

// The usage counts of a club day read through every `clubUsageCounts.<module>` contributor (#1951), in a probe
// process with its own private queue directory.

const USAGE_COUNTS_PROBE = path.join(APP_ROOT, '.ai', 'qa', 'tests', '_fixtures', 'usage-counts-probe', 'probe.mjs')

export type UsageCountsRun = { tenantId: string; organizationId: string; day: string; rolling: boolean }

/** Per module, the counts its contributor returned (null: no contributor registered). */
export type UsageCountsByModule = Record<string, Record<string, number> | null>

/** The counts of each run (club scope and club day in `Europe/Warsaw`), in the order asked. */
export function usageCountsThroughContributors(runs: readonly UsageCountsRun[]): UsageCountsByModule[] {
  const queueDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vereino-probe-queue-'))
  const input = {
    runs: runs.map((run) => ({
      ...run,
      timeZone: CLUB_ZONE,
      from: zoneInstant(run.day, '00:00'),
      to: zoneInstant(addDays(run.day, 1), '00:00'),
    })),
  }
  try {
    const run = spawnSync(process.execPath, [USAGE_COUNTS_PROBE, JSON.stringify(input)], {
      cwd: APP_ROOT,
      env: { ...process.env, QUEUE_BASE_DIR: queueDir },
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      timeout: 300_000,
    })
    const last = run.stdout.trimEnd().split(/\r?\n/).pop() ?? ''
    if (run.status !== 0 || !last.startsWith('{')) {
      throw new Error(
        `[internal] the usage counts probe exited ${String(run.status)}: ${run.stderr}\n${run.stdout.slice(-4000)}`,
      )
    }
    return (JSON.parse(last) as { results: UsageCountsByModule[] }).results
  } finally {
    fs.rmSync(queueDir, { recursive: true, force: true })
  }
}

/** All counts of one run flattened into one record (each key has one owner module). */
export function flatCounts(counts: UsageCountsByModule): Record<string, number> {
  return Object.assign({}, ...Object.values(counts).map((value) => value ?? {})) as Record<string, number>
}
