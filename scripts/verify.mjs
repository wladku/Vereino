// The single canonical gate (engineering standards S2): every step is blocking and runs in order.
// Usage: yarn verify [--from <step>] [--list] [--overlay]
// Adding a check means adding a step here and nowhere else.
//
// `--overlay` (enterprise package spec DD-E10, phase 2; #853): the tree is the Enterprise overlay build
// (`scripts/enterprise-overlay.mjs` ran), so `forbidden-packages:check` gets `--overlay` and accepts the overlay's app
// manifest and lockfile lines, and `entity-tables:check` gets `--overlay` and requires the overlaid package's entity
// files in the generated registry (#1754). Only the private Enterprise CI passes it; every other step runs unchanged.
//
// Limits (#970): a step that runs longer than VERIFY_STEP_TIMEOUT_MINUTES (default 10 min, about 3.5x the longest
// step on CI: lint 173 s, build 128 s, test 37 s on 2026-11-30) is stopped with its whole process tree and the gate
// fails with the step name and the limit; 0 switches the cap off. Unit tests also cap their own heap and test time
// (`NODE_OPTIONS=--max-old-space-size` and `--test-timeout` in the workspace `test` scripts). The build server's
// watchdog (8 GiB per process, 16 GiB per run, 60 min) is only the last resort.
import { spawn, spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const DEFAULT_STEP_TIMEOUT_MINUTES = 10
// Exit code of a step stopped at its limit, as timeout(1) reports it.
export const TIMED_OUT_STATUS = 124

export const STEPS = [
  { name: 'generate', args: ['generate'] },
  { name: 'typecheck', args: ['typecheck'] },
  { name: 'entity-tables:check', args: ['entity-tables:check'], overlayArgs: ['--overlay'] },
  { name: 'typecheck:packages', args: ['typecheck:packages'] },
  { name: 'typecheck:qa', args: ['typecheck:qa'] },
  { name: 'lint', args: ['lint'] },
  { name: 'secrets:check', args: ['secrets:check'] },
  { name: 'format:check', args: ['format:check'] },
  { name: 'ds:check', args: ['ds:check'] },
  { name: 'i18n:check-hardcoded', args: ['i18n:check-hardcoded', '--strict'] },
  { name: 'contracts:check', args: ['contracts:check'] },
  { name: 'route-isolation:check', args: ['route-isolation:check'] },
  { name: 'settings-prefixes:check', args: ['settings-prefixes:check'] },
  { name: 'glossary:check', args: ['glossary:check'] },
  { name: 'qa-texts:check', args: ['qa-texts:check'] },
  { name: 'di-commands:check', args: ['di-commands:check'] },
  { name: 'forbidden-packages:check', args: ['forbidden-packages:check'], overlayArgs: ['--overlay'] },
  { name: 'lessons:check', args: ['lessons:check'] },
  { name: 'spec-changelogs:check', args: ['spec-changelogs:check'] },
  { name: 'spec-questions:check', args: ['spec-questions:check'] },
  { name: 'dockerfiles:check', args: ['dockerfiles:check'] },
  { name: 'ci-runners:check', args: ['ci-runners:check'] },
  { name: 'android:check', args: ['android:check'] },
  { name: 'store-listing:check', args: ['store-listing:check'] },
  { name: 'vps-compose:check', args: ['vps-compose:check'] },
  { name: 'test', args: ['test'] },
  { name: 'test:scripts', args: ['test:scripts'] },
  { name: 'build', args: ['build'] },
]

export function parseArgs(argv) {
  const fromIndex = argv.indexOf('--from')
  const from = fromIndex >= 0 ? argv[fromIndex + 1] : undefined
  if (fromIndex >= 0 && !STEPS.some((step) => step.name === from)) {
    throw new Error(`unknown step for --from: ${String(from)} (steps: ${STEPS.map((step) => step.name).join(', ')})`)
  }
  return { from, list: argv.includes('--list'), overlay: argv.includes('--overlay') }
}

// The yarn arguments of one step; in the overlay shape a step may add its `overlayArgs`.
export function stepArgs(step, { overlay = false } = {}) {
  return overlay && step.overlayArgs ? [...step.args, ...step.overlayArgs] : step.args
}

// The per-step wall-clock limit in minutes; 0 means no limit.
export function stepTimeoutMinutes(env = process.env) {
  const raw = env.VERIFY_STEP_TIMEOUT_MINUTES
  if (raw === undefined || raw === '') return DEFAULT_STEP_TIMEOUT_MINUTES
  const minutes = Number(raw)
  if (!Number.isFinite(minutes) || minutes < 0) {
    throw new Error(`VERIFY_STEP_TIMEOUT_MINUTES must be a number of minutes >= 0, got: ${raw}`)
  }
  return minutes
}

function formatSeconds(milliseconds) {
  return `${(milliseconds / 1000).toFixed(0)}s`
}

// Sends `signal` to a step and everything it started: yarn runs the script in child processes that would
// otherwise outlive it. POSIX steps run in their own process group; Windows has no groups, so taskkill /T.
export function killTree(
  pid,
  signal,
  { platform = process.platform, kill = process.kill, spawnSyncImpl = spawnSync } = {},
) {
  if (platform === 'win32') {
    spawnSyncImpl('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore' })
    return
  }
  try {
    kill(-pid, signal)
  } catch {
    // The group already exited.
  }
}

// Runs one `yarn` step and resolves `{ status, timedOut }`. A step killed by a signal has no status and counts as
// failed; a step stopped at its limit reports TIMED_OUT_STATUS.
export function runYarn(
  args,
  {
    timeoutMs = 0,
    platform = process.platform,
    spawnImpl = spawn,
    killTreeImpl = killTree,
    signals = process,
    setTimer = setTimeout,
    clearTimer = clearTimeout,
  } = {},
) {
  return new Promise((resolve) => {
    const posix = platform !== 'win32'
    const child = spawnImpl('yarn', args, { stdio: 'inherit', shell: !posix, detached: posix })
    let timedOut = false
    const timer =
      timeoutMs > 0
        ? setTimer(() => {
            timedOut = true
            killTreeImpl(child.pid, 'SIGKILL')
          }, timeoutMs)
        : null
    // A detached group no longer receives the terminal's Ctrl+C, so pass it on.
    const forward = (signal) => killTreeImpl(child.pid, signal)
    const forwarded = posix ? ['SIGINT', 'SIGTERM'] : []
    for (const signal of forwarded) signals.on(signal, forward)
    let settled = false
    const settle = (status) => {
      if (settled) return
      settled = true
      if (timer !== null) clearTimer(timer)
      for (const signal of forwarded) signals.off(signal, forward)
      resolve({ status: timedOut ? TIMED_OUT_STATUS : (status ?? 1), timedOut })
    }
    child.on('error', () => settle(1))
    child.on('close', (code) => settle(code))
  })
}

// Runs the steps in order and resolves the exit code of the first failing step (0 when all pass).
export async function verify({ argv, run = runYarn, log = console.log, now = Date.now, env = process.env }) {
  const { from, list, overlay } = parseArgs(argv)
  if (list) {
    for (const step of STEPS) log(`${step.name}: yarn ${stepArgs(step, { overlay }).join(' ')}`)
    return 0
  }
  const minutes = stepTimeoutMinutes(env)
  const steps = from ? STEPS.slice(STEPS.findIndex((step) => step.name === from)) : STEPS
  const results = []
  for (const step of steps) {
    const args = stepArgs(step, { overlay })
    log(`\n[verify] ${step.name}: yarn ${args.join(' ')}`)
    const started = now()
    const { status, timedOut } = await run(args, { timeoutMs: minutes * 60_000 })
    results.push({ name: step.name, status, timedOut, duration: now() - started })
    if (timedOut) log(`[verify] ${step.name} exceeded the step limit of ${String(minutes)} min and was stopped`)
    if (status !== 0) break
  }
  log('\n[verify] summary')
  for (const { name, status, timedOut, duration } of results) {
    const label = status === 0 ? 'pass' : timedOut ? 'TIME' : 'FAIL'
    log(`  ${label}  ${name.padEnd(24)} ${formatSeconds(duration)}`)
  }
  const failed = results.find((result) => result.status !== 0)
  if (failed) {
    const reason = failed.timedOut ? ` (exceeded the step limit of ${String(minutes)} min)` : ''
    log(`[verify] failed at ${failed.name}${reason}; fix it and resume with: yarn verify --from ${failed.name}`)
    return failed.status
  }
  log(`[verify] all ${String(results.length)} step(s) passed`)
  return 0
}

/* node:coverage ignore next 3 */
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await verify({ argv: process.argv.slice(2) })
}
