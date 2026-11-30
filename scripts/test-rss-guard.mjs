// RSS guard for test processes (#977). `--max-old-space-size` (#970) caps only the V8 heap: memory held by
// Buffers, ArrayBuffers or native code grows past it unchecked, and a leaking worker can fill the build server
// before the per-step time limit or the server watchdog stops it. The guard reads the process's total memory
// (RSS) once a second and, above `TEST_RSS_LIMIT_MB`, prints the file and test that was running and ends the
// process with exit code 1. Jest loads it from `packages/app/jest.setup.ts`; every `node --test` suite preloads
// it with `--import <repo>/scripts/test-rss-guard-preload.mjs`, so it holds however the tests are started.
// It checks between turns of the event loop: a test that allocates in one synchronous loop is stopped by the
// heap cap or the server watchdog instead.

const MIB = 1024 * 1024

// About 4x the largest RSS measured on a test process (506 MiB, `packages/ui`, 2026-11-30) and a quarter of
// the server watchdog's 8 GiB per process.
export const DEFAULT_RSS_LIMIT_MB = 2048
export const CHECK_INTERVAL_MS = 1000

// The limit in bytes from `TEST_RSS_LIMIT_MB`; unset or empty = the default, `0` = off.
export function rssLimitBytes(env) {
  const raw = (env.TEST_RSS_LIMIT_MB ?? '').trim()
  if (raw === '') return DEFAULT_RSS_LIMIT_MB * MIB
  const mb = Number(raw)
  if (!Number.isFinite(mb) || mb < 0) {
    throw new Error(`TEST_RSS_LIMIT_MB must be a number of MiB (0 = off), got "${env.TEST_RSS_LIMIT_MB}"`)
  }
  return Math.round(mb * MIB)
}

export function overLimit(rss, limitBytes) {
  return limitBytes > 0 && rss > limitBytes
}

export function rssGuardMessage({ pid, rss, limitBytes, file, test }) {
  return [
    `[test-rss-guard] process ${pid} uses ${Math.round(rss / MIB)} MiB of memory (RSS), above the limit of ` +
      `${Math.round(limitBytes / MIB)} MiB (TEST_RSS_LIMIT_MB): stopping it.`,
    `[test-rss-guard]   file: ${file || 'unknown'}`,
    `[test-rss-guard]   test: ${test || 'none running (between tests)'}`,
    '',
  ].join('\n')
}

// Starts the periodic check. Everything with a side effect is injected, so the logic is tested without
// real memory pressure. Returns `check` (one check now; true when it stopped the process) and `stop`.
export function startRssGuard({
  limitBytes,
  pid,
  readRss,
  running,
  write,
  exit,
  setInterval,
  clearInterval,
  intervalMs = CHECK_INTERVAL_MS,
}) {
  if (limitBytes <= 0) return { check: () => false, stop: () => {} }
  const check = () => {
    const rss = readRss()
    if (!overLimit(rss, limitBytes)) return false
    write(rssGuardMessage({ pid, rss, limitBytes, ...running() }))
    exit(1)
    return true
  }
  const timer = setInterval(check, intervalMs)
  // Never keeps a finished test process alive.
  timer.unref()
  return { check, stop: () => clearInterval(timer) }
}

// The guard on a real process. `running` names the file and test that is running now.
/**
 * @param {{
 *   running: () => { file?: string, test?: string },
 *   proc?: Pick<NodeJS.Process, 'env' | 'pid' | 'memoryUsage' | 'stderr' | 'exit'>,
 *   timers?: { setInterval: (fn: () => void, ms: number) => { unref(): unknown }, clearInterval: (timer: any) => void },
 * }} options
 */
export function installRssGuard({ running, proc = process, timers = globalThis }) {
  return startRssGuard({
    limitBytes: rssLimitBytes(proc.env),
    pid: proc.pid,
    readRss: () => proc.memoryUsage().rss,
    running,
    write: (text) => proc.stderr.write(text),
    exit: (code) => proc.exit(code),
    setInterval: timers.setInterval,
    clearInterval: timers.clearInterval,
  })
}

// The guard in a `node --test` process. In a per-file child (`NODE_TEST_CONTEXT` is set) root-level hooks of
// `node:test` record the running test; the runner process itself has no test file and no test.
export async function installNodeTestRssGuard({ proc = process, loadNodeTest = () => import('node:test') } = {}) {
  let current
  if (proc.env.NODE_TEST_CONTEXT) {
    const { beforeEach, afterEach } = await loadNodeTest()
    beforeEach((t) => {
      current = t.fullName
    })
    afterEach(() => {
      current = undefined
    })
  }
  return installRssGuard({
    proc,
    running: () => ({ file: proc.env.NODE_TEST_CONTEXT ? proc.argv[1] : 'node --test runner', test: current }),
  })
}
