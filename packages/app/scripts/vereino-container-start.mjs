// Starting a Testcontainers container with a published port on a shared rootless Docker daemon (#1351).
// On the self-hosted runners every slot shares the runner user's rootless Docker. Its port allocator lives in
// RootlessKit's network namespace and hands out host ports from that namespace's ephemeral range (32768–60999), which
// it cannot see is in use on the host: the host's own outgoing connections take ports from the same range. RootlessKit
// then fails to listen on the host port and the start fails with `failed to set up container networking: driver failed
// programming external connectivity … PortManager.AddPort(): listen tcp4 0.0.0.0:<port>: bind: address already in use`.
// The allocator moves on to the next port, so a new start almost always succeeds. Only that error is retried; any other
// failure surfaces at once. Testcontainers starts its Ryuk container inside the first `start()` and tries again on the
// next one when Ryuk itself failed, so this covers Ryuk too. A container that failed to start stays created, with the
// session label Ryuk removes when the process ends.

/** Messages of a start that failed only because the host port was taken (rootless Docker and plain Docker). */
export const PORT_BIND_ERROR_PATTERNS = [
  /failed programming external connectivity/,
  /PortManager\.AddPort\(\)/,
  /address already in use/,
  /port is already allocated/,
]
export const DEFAULT_START_ATTEMPTS = 5
export const DEFAULT_RETRY_DELAY_MS = 500

/** Whether `error` is a container start that failed on its published host port. */
export function isPortBindError(error) {
  const message = error instanceof Error ? error.message : String(error ?? '')
  return PORT_BIND_ERROR_PATTERNS.some((pattern) => pattern.test(message))
}

/**
 * Runs `start` (a function that builds and starts one container) and runs it again, up to `attempts` times in all,
 * while it fails with a port bind error; waits `delayMs` times the attempt number between attempts.
 */
export async function startWithPortRetry(
  start,
  {
    attempts = DEFAULT_START_ATTEMPTS,
    delayMs = DEFAULT_RETRY_DELAY_MS,
    sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    log = console.warn,
    label = 'container',
  } = {},
) {
  const attempt = async (number) => {
    try {
      return await start()
    } catch (error) {
      if (number >= attempts || !isPortBindError(error)) throw error
      log(
        `[ephemeral] ${label}: host port taken, starting it again (attempt ${String(number + 1)} of ${String(attempts)})`,
      )
      await sleep(delayMs * number)
      return attempt(number + 1)
    }
  }
  return attempt(1)
}
