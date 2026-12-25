// Fixtures of the club milestones contract (#1950): runs the QA-only probe that asks the five `clubMilestones.<module>`
// DI contributors, in a process of its own with a private queue directory (the `groups-directory-probe` pattern).
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { APP_ROOT } from './club'

const CLUB_MILESTONES_PROBE = path.join(
  APP_ROOT,
  '.ai',
  'qa',
  'tests',
  '_fixtures',
  'club-milestones-probe',
  'probe.mjs',
)

type Scope = { tenantId: string; organizationId: string }

export type ProbeMilestone = { at: string; precision: 'exact' | 'approximate' }

export type ClubMilestonesProbeResult = {
  /** Per club asked: the modules with a registered contributor and each module's answer. */
  milestones: { registered: string[]; answer: Record<string, Record<string, ProbeMilestone>> }[]
  /** Per sign-in asked: the sign-in milestones it reaches. */
  signIns: string[][]
}

export function clubMilestonesThroughProbe(input: {
  clubs: (Scope & { keys?: string[] })[]
  signIns?: (Scope & { userId: string })[]
}): ClubMilestonesProbeResult {
  const queueDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vereino-probe-queue-'))
  try {
    const run = spawnSync(process.execPath, [CLUB_MILESTONES_PROBE, JSON.stringify(input)], {
      cwd: APP_ROOT,
      env: { ...process.env, QUEUE_BASE_DIR: queueDir },
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      timeout: 300_000,
    })
    const last = run.stdout.trimEnd().split(/\r?\n/).pop() ?? ''
    if (run.status !== 0 || !last.startsWith('{')) {
      throw new Error(
        `[internal] the club milestones probe exited ${String(run.status)}: ${run.stderr}\n${run.stdout.slice(-4000)}`,
      )
    }
    return JSON.parse(last) as ClubMilestonesProbeResult
  } finally {
    fs.rmSync(queueDir, { recursive: true, force: true })
  }
}
